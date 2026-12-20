import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { checkPendingProbes, fetchActiveSeedAccounts, sendDomainProbes, sendPlacementProbes } from '@/lib/server/inbox-placement-scanner'
import { domainsToProbe, PROBED_STATES } from '@/lib/domain-ramp'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'
import { recordAutomationRun, withAutomationLock } from '@/lib/server/automation-runs'
import { getSendWindow } from '@/lib/send-window'

/** Probes go out once this share of the day's send window has passed (~2h in). */
const PROBE_WINDOW_FRACTION = 0.2

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function verifyCronAuth(req: NextRequest): Promise<{ authorized: boolean; response?: NextResponse }> {
  const cronSecret =
    process.env.CRON_SECRET?.trim() ||
    process.env.CRON_API_KEY?.trim() ||
    process.env.WARMUP_ADVANCE_SECRET?.trim()

  const authHeader = req.headers.get('authorization')?.trim()
  const customHeader = req.headers.get('x-cron-secret')?.trim()
  const url = new URL(req.url)
  const querySecret =
    url.searchParams.get('secret')?.trim() ||
    url.searchParams.get('cron_secret')?.trim()

  if (cronSecret) {
    if (
      authHeader === `Bearer ${cronSecret}` ||
      customHeader === cronSecret ||
      querySecret === cronSecret
    ) {
      return { authorized: true }
    }
  }

  try {
    const auth = await requireRole(req, 'operator')
    if (!auth.errorResponse) {
      return { authorized: true }
    }
  } catch {
    // Non-fatal
  }

  if (!cronSecret && (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')) {
    return { authorized: true }
  }

  return {
    authorized: false,
    response: NextResponse.json(
      { error: 'Unauthorized: Invalid or missing cron secret authorization', code: 'UNAUTHORIZED' },
      { status: 401 }
    ),
  }
}

/** The most recent campaign's copy, for domain probes when no campaign is running or paused. */
async function latestCampaignCopy(columns: string) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('campaigns').select(columns)
    .order('updated_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw error
  return ((data || [])[0] as unknown as { id: string; subject: string; body_template: string; throttling?: { selectedMailboxes?: string[]; trackOpens?: boolean } | null }) ?? null
}

async function handle(req: NextRequest) {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) {
    return auth.response
  }

  return withAutomationLock('inbox-placement-scan', () => scan(req))
}

async function scan(req: NextRequest) {
  // ?campaign_id=<id> sends that campaign's probes now (manual test), outside
  // the window if need be -- still at most once per UTC day.
  const url = new URL(req.url)
  const targetCampaignId = url.searchParams.get('campaign_id')?.trim()

  try {
    if (!supabase) throw new Error('Database not configured')
    const seedAccounts = await fetchActiveSeedAccounts()
    if (seedAccounts.length === 0) {
      await recordAutomationRun('inbox-placement-scan', 'Inbox placement probe', 'idle', { seedAccountsCount: 0 })
      return NextResponse.json({ ok: true, message: 'No seed accounts configured', seedAccountsCount: 0, probesSent: [] })
    }

    // 1. Look up probes sent earlier.
    const checked = await checkPendingProbes()

    // 2. Once per UTC day per running campaign, send new probes -- inside the
    // send window, ~2h after it opens, so they go out among real sends.
    // With nothing running (e.g. Bounce Guard paused the campaign), keep
    // probing with the latest paused campaign's copy: placement while paused
    // is what tells you whether it's safe to resume. Paused mailboxes are
    // skipped either way, so a resting domain stays silent.
    const window = getSendWindow()
    const dueToday = window.open && window.elapsedFraction >= PROBE_WINDOW_FRACTION
    const probesSent = []
    const domainProbes: Awaited<ReturnType<typeof sendDomainProbes>>[] = []
    if (targetCampaignId || dueToday) {
      const columns = 'id, subject, body_template, throttling'
      let query = supabase.from('campaigns').select(columns).eq('status', 'running')
      if (targetCampaignId) query = supabase.from('campaigns').select(columns).eq('id', targetCampaignId)
      let { data: campaigns, error } = await allRows(query)
      if (error) throw error
      if (!targetCampaignId && (campaigns || []).length === 0) {
        ;({ data: campaigns, error } = await supabase
          .from('campaigns')
          .select(columns)
          .eq('status', 'paused')
          .order('updated_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(1))
        if (error) throw error
      }
      const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`
      for (const campaign of campaigns || []) {
        const { count, error: countError } = await supabase
          .from('inbox_placement_results')
          .select('id', { count: 'exact', head: true })
          .eq('campaign_id', campaign.id)
          .gte('sent_at', dayStart)
        if (countError) throw countError
        if ((count ?? 0) > 0) continue
        probesSent.push({ campaignId: campaign.id, ...(await sendPlacementProbes(campaign)) })
      }

      // 3. Every aging/ramping/active domain the campaign probes didn't
      // cover gets its own test, with the latest campaign's copy (scheduled
      // runs only: a manual ?campaign_id test probes just that campaign).
      const copy = targetCampaignId ? null : ((campaigns || [])[0] ?? (await latestCampaignCopy(columns)))
      if (copy) {
        const { data: domainRows, error: domainError } = await allRows(supabase
          .from('sending_domains').select('domain, state').in('state', [...PROBED_STATES]), 'domain')
        if (domainError) throw domainError
        const { data: today, error: todayError } = await allRows(supabase
          .from('inbox_placement_results').select('sending_mailbox').gte('sent_at', dayStart))
        if (todayError) throw todayError
        const probed = new Set((today || []).map((r: { sending_mailbox: string | null }) => String(r.sending_mailbox || '').split('@')[1] || '').filter(Boolean))
        for (const domain of domainsToProbe(domainRows || [], probed)) {
          domainProbes.push(await sendDomainProbes(domain, copy))
        }
      }
    }

    await recordAutomationRun('inbox-placement-scan', 'Inbox placement probe', 'ok', {
      seedAccountsCount: seedAccounts.length,
      probesSent: probesSent.length,
      domainProbes: domainProbes.length,
      probesChecked: checked.checked,
    }).catch((err) => console.error('[inbox-placement-scan] Failed to record automation run:', err))

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      seedAccountsCount: seedAccounts.length,
      checked,
      sendWindowOpen: window.open,
      probesSent,
      domainProbes,
    })
  } catch (err) {
    console.error('[inbox-placement-scan] Error scanning seed accounts:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  return handle(req)
}

export async function GET(req: NextRequest) {
  return handle(req)
}
