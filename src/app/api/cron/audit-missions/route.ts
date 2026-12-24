import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import {
  isAuditWindowElapsed,
  calculateMissionMetrics,
  type FleetMissionRow,
} from '@/lib/server/fleet-mission-service'
import { sendMissionScorecardTelegram } from '@/lib/server/telegram-bot'
import { requireRole } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Same auth as the other cron handlers: a shared cron secret for the scheduler,
 * or an authenticated operator/admin session for a manual trigger. This sweep
 * sends Telegram scorecards and finalizes missions, so it must not be public.
 */
async function authorized(req: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim() || process.env.CRON_API_KEY?.trim() || process.env.WARMUP_ADVANCE_SECRET?.trim()
  const authHeader = req.headers.get('authorization')?.trim()
  const customHeader = req.headers.get('x-cron-secret')?.trim()
  const querySecret = new URL(req.url).searchParams.get('secret')?.trim()
  if (cronSecret && (authHeader === `Bearer ${cronSecret}` || customHeader === cronSecret || querySecret === cronSecret)) return true
  try {
    if (!(await requireRole(req, 'operator')).errorResponse) return true
  } catch { /* fall through */ }
  return !cronSecret && process.env.NODE_ENV === 'development'
}

/**
 * Sweep handler that finalizes auditing missions whose 15-minute cooldown has elapsed,
 * updates status to completed, and dispatches the Telegram deliverability scorecard.
 */
async function runAuditSweep() {
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return { ok: false, error: 'Database client unavailable' }
  }

  // Fetch missions currently in the auditing state
  const { data: auditingMissions, error: fetchErr } = await allRows(supabase
    .from('fleet_missions')
    .select('*, fleet_agents!inner(display_name, mailboxes!inner(email))')
    .eq('status', 'auditing'))

  if (fetchErr) {
    return { ok: false, error: fetchErr.message }
  }

  const finalized: Array<{ id: string; title: string; metrics: unknown }> = []

  for (const m of (auditingMissions || [])) {
    if (!isAuditWindowElapsed(m.audit_started_at, 15)) {
      continue
    }

    const metrics = calculateMissionMetrics(
      m.sent_count,
      m.bounced_count,
      m.complaint_count
    )

    // Gather ESP distribution
    const { data: leads, error: leadError } = await allRows(supabase
      .from('fleet_mission_leads')
      .select('esp_provider')
      .eq('mission_id', m.id))

    if (leadError) throw leadError
    const espBreakdown: Record<string, number> = {
      google: 0,
      microsoft: 0,
      yahoo: 0,
      corporate: 0,
    }

    for (const l of (leads || [])) {
      if (espBreakdown[l.esp_provider] !== undefined) {
        espBreakdown[l.esp_provider]++
      }
    }

    // Mark completed
    const completedAt = new Date().toISOString()
    await supabase
      .from('fleet_missions')
      .update({
        status: 'completed',
        completed_at: completedAt,
        updated_at: completedAt,
      })
      .eq('id', m.id)

    // Dispatch Telegram Scorecard
    const dotName = (m as any).fleet_agents?.display_name || 'Autonomous Dot'
    const dotEmail = (m as any).fleet_agents?.mailboxes?.email || 'hello@getgatewaysglobal.com'

    try {
      await sendMissionScorecardTelegram({
        missionTitle: m.title,
        dotName,
        dotEmail,
        targetCount: m.target_lead_count,
        metrics,
        espBreakdown,
      })
    } catch (telegramErr) {
      console.warn(`[audit-cron] Failed to dispatch Telegram scorecard for ${m.id}:`, telegramErr)
    }

    finalized.push({
      id: m.id,
      title: m.title,
      metrics,
    })
  }

  return { ok: true, finalizedCount: finalized.length, finalized }
}

export async function GET(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const result = await runAuditSweep()
  return NextResponse.json(result)
}

export async function POST(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const result = await runAuditSweep()
  return NextResponse.json(result)
}
