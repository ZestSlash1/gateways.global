import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { blastRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import {
  createCampaign,
  startCampaign,
  pauseCampaign,
  cancelCampaign,
  getCampaign,
  type ListmonkCampaign,
  type ListmonkCreateCampaignInput,
} from '@/lib/listmonk'
import { isSmtpConfigured } from '@/lib/server/mailer'
import { dispatchBlastDirect, redistributeMailboxPool } from '@/lib/server/blast-worker'
import { supabase, updateCampaignStatus, updateCampaignRecord, deleteCampaignRecord, fetchLeads } from '@/lib/supabase'
import { checkWarmupAllowed } from '@/lib/warmup-guard'

export async function POST(req: NextRequest) {
  // 1. RBAC authentication guard (first statement)
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Enforce rate limiting (campaign_start: 5/min)
  const rateLimit = await enforceRateLimit(req, 'campaign_start', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 3. Request body parsing and validation via Zod
  const rawBody = await req.json().catch(() => ({}))
  const parsed = blastRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const {
    campaignId,
    action = 'start',
    domain = 'gateways.global',
    name,
    subject,
    body,
    bodyTemplate,
    lists = [1],
    template_id,
    from_email,
    fromMailboxes,
    trackOpens,
    leadCount,
    leads: inputLeads,
    recipients: inputRecipients,
    throttling,
  } = parsed.data

  // Direct-SMTP path: mailcow is dialed directly for sending campaigns.
  // Listmonk is strictly a suppression/blocklist store, not a sending engine.
  // campaignId here is the Supabase `campaigns` row id.
  if (isSmtpConfigured()) {
    const id = String(campaignId)

    // Every action reports the database result; they all used to answer
    // ok:true whatever happened.
    const failed = (what: string, error?: unknown, status = 500) =>
      NextResponse.json(
        { ok: false, error: `${what}${error instanceof Error ? `: ${error.message}` : ''}` },
        { status }
      )

    if (action === 'delete') {
      const res = await deleteCampaignRecord(id)
      if (!res.ok) return failed('Deleting the campaign failed', res.error)
      return NextResponse.json({ ok: true, campaignId: id, status: 'deleted' })
    }

    if (action === 'modify') {
      const updates: Record<string, any> = {}
      if (name) updates.name = name
      if (subject) updates.subject = subject
      if (bodyTemplate || body) updates.body_template = bodyTemplate || body
      // Status changes go through pause/resume/cancel (setting 'running' here
      // skipped the queue entirely).
      if (throttling) {
        // Merge: campaigns.throttling also holds selectedMailboxes and
        // trackOpens, which the resume worker reads. Replacing the object
        // with just the pacing fields emptied the campaign's mailbox pool.
        if (!supabase) return failed('Supabase is not configured')
        const { data: existing, error: readError } = await supabase
          .from('campaigns')
          .select('throttling')
          .eq('id', id)
          .maybeSingle()
        // A failed read must not save pacing-only throttling over the
        // campaign's mailbox pool.
        if (readError) return failed('Reading the campaign failed', new Error(readError.message))
        if (!existing) return failed('Campaign not found', undefined, 404)
        updates.throttling = { ...((existing.throttling as Record<string, unknown>) || {}), ...throttling }
      }
      const res = await updateCampaignRecord(id, updates)
      if (!res.ok) return failed('Saving the campaign failed', res.error)

      if (
        updates.throttling &&
        Array.isArray((updates.throttling as any).selectedMailboxes) &&
        (updates.throttling as any).selectedMailboxes.length > 0
      ) {
        try {
          await redistributeMailboxPool(id, (updates.throttling as any).selectedMailboxes)
        } catch (queueErr) {
          console.warn('[campaigns/blast] Non-fatal: failed to redistribute queue on modify:', queueErr)
        }
      }

      return NextResponse.json({ ok: true, campaignId: id, status: 'modified' })
    }

    // Resume continues the existing queue (the resume-blasts job drains it
    // under each mailbox's warmup cap). It used to fall through to the start
    // path below, which re-queued every active lead -- duplicate sends.
    if (action === 'resume') {
      // Nothing queued means nothing to resume: "Start Sending" on a draft
      // used to flip it to running, then the resume job marked it completed
      // with 0 sent.
      if (supabase) {
        const { count, error } = await supabase
          .from('blast_queue')
          .select('id', { count: 'exact', head: true })
          .eq('campaign_id', id)
          .eq('status', 'pending')
        if (error) return failed('Checking the queue failed', new Error(error.message))
        if (!count) {
          return failed('This campaign has nothing queued to send. Create a new campaign to send to a list.', undefined, 400)
        }
      }
      const res = await updateCampaignStatus(id, 'running')
      if (!res.ok) return failed('Resuming the campaign failed')
      return NextResponse.json({ ok: true, campaignId: id, status: 'running' })
    }

    if (action === 'pause' || action === 'cancel') {
      const next = action === 'pause' ? 'paused' : 'completed'
      const res = await updateCampaignStatus(id, next)
      if (!res.ok) return failed(`${action === 'pause' ? 'Pausing' : 'Cancelling'} the campaign failed`)
      return NextResponse.json({ ok: true, campaignId: id, status: next })
    }

    // The whole selected pool sends, each mailbox under its own warmup cap
    // (previously only the first selected mailbox was ever used).
    const pool = Array.from(
      new Set([...(fromMailboxes || []), from_email].filter((m): m is string => Boolean(m)).map((m) => m.toLowerCase()))
    )
    if (pool.length === 0) {
      // Used to fall back to SMTP_USER (dispatch@gateways.global), silently
      // sending the campaign from a mailbox nobody selected.
      return NextResponse.json({ ok: false, error: 'Select at least one sending mailbox.' }, { status: 400 })
    }
    // Paused mailboxes never send; queueing rows on them would strand those recipients.
    if (supabase) {
      const { data: pausedRows } = await supabase.from('mailboxes').select('email').in('email', pool).eq('status', 'paused')
      const paused = new Set((pausedRows || []).map((r: { email: string }) => r.email.toLowerCase()))
      for (let i = pool.length - 1; i >= 0; i--) if (paused.has(pool[i])) pool.splice(i, 1)
      if (pool.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'Every selected mailbox is paused. Resume one or pick an active mailbox.' },
          { status: 400 }
        )
      }
    }

    // Normalize any provided recipients/leads
    const explicitRecipients: Array<{
      email: string
      firstName?: string
      lastName?: string
      company?: string
      phone?: string
      customFields?: Record<string, string>
    }> = []

    if (Array.isArray(inputLeads)) {
      for (const item of inputLeads) {
        if (typeof item === 'string') {
          explicitRecipients.push({ email: item })
        } else if (item && typeof item === 'object') {
          explicitRecipients.push({
            email: item.email,
            firstName: item.firstName || item.name,
            lastName: item.lastName,
            company: item.company,
            phone: item.phone,
            customFields: (item.metadata as Record<string, string>) || {},
          })
        }
      }
    } else if (Array.isArray(inputRecipients)) {
      for (const email of inputRecipients) {
        if (typeof email === 'string') {
          explicitRecipients.push({ email })
        }
      }
    }

    const activeDbLeadsCount = explicitRecipients.length === 0
      ? (await fetchLeads(domain)).filter((l) => l.status === 'active').length
      : explicitRecipients.length

    const requestedCount = explicitRecipients.length > 0
      ? (leadCount ? Math.min(leadCount, explicitRecipients.length) : explicitRecipients.length)
      : (leadCount || activeDbLeadsCount)
    if (requestedCount === 0) return failed('There are no recipients to send to.', undefined, 400)

    // Today's allowance across the pool. Anything beyond it stays queued and
    // drips out on later days via the resume job, so a spent allowance is
    // reported, not refused.
    const perMailboxShare = Math.ceil(requestedCount / pool.length)
    const poolChecks = await Promise.all(pool.map((m) => checkWarmupAllowed(m, perMailboxShare)))
    const allowedToday = Math.min(
      requestedCount,
      poolChecks.reduce((n, c) => n + c.allowed, 0)
    )
    const queuedRemainder = requestedCount - allowedToday

    const started = await updateCampaignStatus(id, 'running')
    if (!started.ok) return failed('Starting the campaign failed (campaign row not found or not writable)')

    // Fire-and-forget: a real blast runs for minutes-to-hours under throttling,
    // far longer than an HTTP request should stay open. The dashboard polls
    // campaigns/send_stats separately to reflect progress.
    dispatchBlastDirect({
      campaignId: id,
      domain,
      subject: subject || `Dispatch Notification - ${domain}`,
      bodyTemplate: bodyTemplate || body || '',
      // The wizard's pacing (it used to be ignored here in favour of fixed
      // 20-45s, while the resume job used the campaign's own settings).
      throttling: {
        minDelaySeconds: Number(throttling?.minDelaySeconds) || 20,
        maxDelaySeconds: Number(throttling?.maxDelaySeconds) || 45,
        maxPerHour: Number(throttling?.maxPerHour) || 180,
        trackOpens: trackOpens ?? false,
      },
      leadCount: requestedCount,
      fromMailboxes: pool,
      recipients: explicitRecipients.length > 0 ? explicitRecipients : undefined,
    }).catch((err) => {
      console.error('[Blast Route] Direct SMTP dispatch failed:', err)
    })

    return NextResponse.json({
      ok: true,
      campaignId: id,
      status: 'running',
      allowed: allowedToday,
      queuedRemainder,
      warning:
        queuedRemainder > 0
          ? `${allowedToday} of ${requestedCount} can send today across ${pool.length} mailbox(es); the remaining ${queuedRemainder} are queued and will send as warmup allowances refresh.`
          : undefined,
      mailboxes: pool,
      warmup: {
        remainingToday: allowedToday,
        perMailbox: pool.map((mailbox, i) => ({
          mailbox,
          cap: poolChecks[i].cap,
          rampDay: poolChecks[i].rampDay,
          sentToday: poolChecks[i].sentToday,
          allowedToday: poolChecks[i].allowed,
        })),
      },
    })
  }

  try {
    let campaign: ListmonkCampaign | null = null
    const numericId = typeof campaignId === 'number' ? campaignId : parseInt(String(campaignId), 10)

    // Attempt to load existing campaign from Listmonk if numeric ID is valid
    if (!isNaN(numericId) && numericId > 0) {
      try {
        campaign = await getCampaign(numericId)
      } catch {
        // Not found by ID in Listmonk, will create below if creating
      }
    }

    // If campaign does not exist yet, create it via Listmonk client
    if (!campaign) {
      const createInput: ListmonkCreateCampaignInput = {
        name: name || `Campaign ${campaignId}`,
        subject: subject || `Dispatch Notification - ${domain}`,
        lists: lists.length > 0 ? lists : [1],
        body: body || bodyTemplate || '',
        from_email: from_email || `dispatch@${domain}`,
        template_id,
      }
      campaign = await createCampaign(createInput)
    }

    // Execute requested campaign status transition
    if (action === 'start' || action === 'resume') {
      await startCampaign(campaign.id)
      campaign.status = 'running'
    } else if (action === 'pause') {
      await pauseCampaign(campaign.id)
      campaign.status = 'paused'
    } else if (action === 'cancel') {
      await cancelCampaign(campaign.id)
      campaign.status = 'cancelled'
    }

    // Return Listmonk campaign details
    return NextResponse.json({
      ok: true,
      campaignId: campaign.id,
      status: campaign.status,
      campaign,
    })
  } catch (error) {
    console.error('[Blast Route] Listmonk proxy operation failed:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Listmonk operation failed',
        campaignId,
      },
      { status: 502 }
    )
  }
}
