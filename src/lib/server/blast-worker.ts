import 'server-only'

import { supabase, fetchLeads, insertBlastQueue, insertLeadRows, isValidUuid, type LeadRow } from '@/lib/supabase'
import { sendMail } from '@/lib/server/mailer'
import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'
import { checkWarmupAllowed, recordWarmupSent } from '@/lib/warmup-guard'
import { injectSeedProbes } from '@/lib/server/inbox-placement-scanner'
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl, getPublicBaseUrl } from '@/lib/server/unsubscribe-link'

export interface DirectBlastThrottling {
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
  /** Stored alongside pacing in campaigns.throttling (like selectedMailboxes) so the resume worker sees it too. */
  trackOpens?: boolean
}

export interface DirectBlastRecipient {
  email: string
  firstName?: string
  lastName?: string
  company?: string
  phone?: string
  customFields?: Record<string, string>
}

export interface DirectBlastInput {
  campaignId: string
  domain: string
  subject: string
  bodyTemplate: string
  throttling: DirectBlastThrottling
  leadCount?: number
  /** Mailbox to send from (e.g. payments@gateways.global). Falls back to the default SMTP_USER identity. */
  fromMailbox?: string
  recipients?: DirectBlastRecipient[] | LeadRow[]
}

function jitterDelayMs(throttling: DirectBlastThrottling): number {
  const min = Math.max(0, throttling.minDelaySeconds ?? 20)
  const max = Math.max(min, throttling.maxDelaySeconds ?? 45)
  const seconds = min + Math.random() * (max - min)
  // Also respect maxPerHour as a floor on spacing between sends.
  const minSpacingFromRate = throttling.maxPerHour > 0 ? 3600 / throttling.maxPerHour : 0
  return Math.max(seconds, minSpacingFromRate) * 1000
}

function leadToRecord(lead: LeadRow): Record<string, string> {
  return {
    firstName: lead.first_name,
    lastName: lead.last_name,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    ...Object.fromEntries(
      Object.entries(lead.custom_fields || {}).map(([k, v]) => [k, String(v)])
    ),
  }
}

/**
 * Sends a campaign directly over SMTP (mailcow), bypassing n8n/Listmonk.
 * Runs detached from the calling HTTP request — the caller should not await
 * this in the response path, since a real blast can take minutes to hours
 * once throttling delays are applied.
 */
export async function dispatchBlastDirect(input: DirectBlastInput): Promise<void> {
  const { campaignId, domain, subject, bodyTemplate, throttling } = input
  const sendingMailbox = input.fromMailbox || process.env.SMTP_USER || `dispatch@${domain}`

  let targetLeads: LeadRow[] = []

  if (input.recipients && input.recipients.length > 0) {
    targetLeads = input.recipients
      .map((r: any) => ({
        id: r.id || crypto.randomUUID(),
        domain,
        email: (r.email || '').trim().toLowerCase(),
        first_name: r.first_name || r.firstName || '',
        last_name: r.last_name || r.lastName || '',
        company: r.company || '',
        phone: r.phone || '',
        status: 'active' as const,
        tags: r.tags || ['campaign-blast'],
        score: r.score ?? 50,
        custom_fields: r.custom_fields || r.customFields || {},
      }))
      .filter((l) => l.email.includes('@'))

    if (input.leadCount && input.leadCount > 0) {
      targetLeads = targetLeads.slice(0, input.leadCount)
    }

    // Persist/upsert target leads to Supabase leads table
    try {
      await insertLeadRows(targetLeads)
    } catch (err) {
      console.warn('[blast-worker] Non-blocking: failed to upsert leads to Supabase:', err)
    }
  } else {
    const leads = (await fetchLeads(domain)).filter((l) => l.status === 'active')
    targetLeads = input.leadCount ? leads.slice(0, input.leadCount) : leads
  }

  if (targetLeads.length === 0) {
    console.warn(`[blast-worker] 0 active leads found for domain "${domain}" and campaign "${campaignId}". Skipping dispatch.`)
    await markCampaignStatus(campaignId, 'completed')
    return
  }

  // Queue all intended recipients in blast_queue
  await insertBlastQueue(
    targetLeads.map((lead) => ({
      campaign_id: campaignId,
      recipient_email: lead.email,
      recipient_data: leadToRecord(lead),
      status: 'pending' as const,
      assigned_mailbox: sendingMailbox,
    }))
  )

  // Inject parallel infrastructure probes to active seed accounts for real inbox placement testing
  try {
    await injectSeedProbes({
      campaignId,
      domain,
      subject,
      bodyTemplate,
      sendingMailbox,
    })
  } catch (err) {
    console.warn('[blast-worker] Seed probe injection failed non-blockingly:', err)
  }

  // Enforce warmup cap for today
  const warmupCheck = await checkWarmupAllowed(sendingMailbox, targetLeads.length)
  const leadsToSend = targetLeads.slice(0, warmupCheck.allowed)

  let sent = 0
  let bounced = 0

  for (const lead of leadsToSend) {
    const mergeData = leadToRecord(lead)
    const outcome = await sendOneTrackedEmail({
      campaignId,
      domain,
      subject,
      bodyTemplate,
      recipientEmail: lead.email,
      mergeData,
      sendingMailbox,
      trackOpens: throttling.trackOpens,
    })
    if (outcome === 'sent') sent += 1
    else bounced += 1

    await updateCampaignCounts(campaignId, sent, bounced)
    await new Promise((resolve) => setTimeout(resolve, jitterDelayMs(throttling)))
  }

  // If there are leads that were blocked by today's warmup cap, keep campaign
  // in paused/queue state so they can drip out over subsequent days.
  if (warmupCheck.blocked > 0) {
    await markCampaignStatus(campaignId, 'paused')
  } else {
    await markCampaignStatus(campaignId, 'completed')
  }
}

/**
 * Renders, sends, and records the result for a single tracked campaign email.
 * Shared by the initial dispatch loop and the stalled-campaign resume worker below,
 * so both paths track opens/clicks and warmup usage identically.
 */
async function sendOneTrackedEmail(input: {
  campaignId: string
  domain: string
  subject: string
  bodyTemplate: string
  recipientEmail: string
  mergeData: Record<string, string>
  sendingMailbox: string
  /** Open-tracking pixel. Off unless the campaign opted in -- the pixel is a known spam-filter signal. */
  trackOpens?: boolean
}): Promise<'sent' | 'failed'> {
  const { campaignId, subject, bodyTemplate, recipientEmail, sendingMailbox, trackOpens = false } = input

  // Templates reference the opt-out link via {{UnsubscribeURL}} (see the
  // preflight compliance check); give every recipient their own signed link.
  const unsubscribeUrl = buildUnsubscribeUrl(recipientEmail, campaignId)
  const mergeData = { ...input.mergeData, UnsubscribeURL: unsubscribeUrl, unsubscribe_url: unsubscribeUrl }

  const resolvedSubject = interpolateVariables(resolveSpintax(subject), mergeData)
  const resolvedBody = interpolateVariables(resolveSpintax(bodyTemplate), mergeData)

  const trackingBase = getPublicBaseUrl()

  let formattedHtml = resolvedBody.includes('<')
    ? resolvedBody
    : resolvedBody
        .split('\n')
        .map((p) => (p.trim() ? `<p style="margin: 0 0 12px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b;">${p}</p>` : '<br/>'))
        .join('')

  formattedHtml = formattedHtml.replace(
    /href="(https?:\/\/[^"]+)"/gi,
    (match, destUrl) => {
      if (destUrl.includes('/api/track/') || destUrl.includes('/api/unsubscribe')) return match
      const clickUrl = `${trackingBase}/api/track/click?c=${encodeURIComponent(campaignId)}&r=${encodeURIComponent(recipientEmail)}&u=${encodeURIComponent(destUrl)}`
      return `href="${clickUrl}"`
    }
  )

  if (trackOpens) {
    const openPixelUrl = `${trackingBase}/api/track/open?c=${encodeURIComponent(campaignId)}&r=${encodeURIComponent(recipientEmail)}`
    formattedHtml += `<img src="${openPixelUrl}" width="1" height="1" alt="" style="display:none !important; width:1px !important; height:1px !important;" />`
  }

  try {
    await sendMail({
      to: recipientEmail,
      subject: resolvedSubject,
      html: formattedHtml,
      text: resolvedBody,
      from: sendingMailbox,
      headers: buildListUnsubscribeHeaders(recipientEmail, campaignId),
    })
    await recordBlastResult(campaignId, recipientEmail, 'sent')
    await recordWarmupSent(sendingMailbox, 1)
    return 'sent'
  } catch (err) {
    await recordBlastResult(campaignId, recipientEmail, 'failed', err instanceof Error ? err.message : String(err))
    return 'failed'
  }
}

export interface StalledCampaignResumeResult {
  campaignId: string
  campaignName: string
  pendingFound: number
  sent: number
  failed: number
  blockedByWarmup: number
  finalStatus: 'completed' | 'paused' | 'running'
}

/**
 * Finds campaigns stuck in 'running' status with undispatched blast_queue rows and
 * resumes sending from where they left off.
 *
 * dispatchBlastDirect() above runs entirely in-process (a for-loop with setTimeout
 * delays between sends) with no persisted cursor beyond the blast_queue rows
 * themselves. Any process restart — a deploy, a crash, a reboot — kills that loop
 * instantly: the campaign stays marked 'running' and sent_count stops moving forever,
 * with the remaining recipients stuck as 'pending' rows nobody ever revisits. This is
 * the recovery path: call it from a scheduled job to pick stalled campaigns back up.
 *
 * @param staleMinutes Only resume campaigns whose `updated_at` is older than this many
 *   minutes, so a campaign actively being dispatched by a live request isn't double-sent.
 * @param batchSize Max pending recipients to send per campaign per invocation, so one
 *   run can't block a scheduled job indefinitely on a huge queue.
 */
export async function resumeStalledCampaigns(
  staleMinutes = 3,
  batchSize = 200
): Promise<StalledCampaignResumeResult[]> {
  if (!supabase) return []

  const { data: runningCampaigns, error } = await supabase
    .from('campaigns')
    .select('id, name, domain, subject, body_template, throttling, updated_at')
    .eq('status', 'running')

  if (error || !runningCampaigns || runningCampaigns.length === 0) {
    if (error) console.error('[blast-resume] Failed to list running campaigns:', error)
    return []
  }

  const staleCutoff = Date.now() - staleMinutes * 60 * 1000
  const results: StalledCampaignResumeResult[] = []

  for (const campaign of runningCampaigns) {
    if (!isValidUuid(campaign.id)) continue

    const updatedAtMs = new Date(campaign.updated_at).getTime()
    if (Number.isFinite(updatedAtMs) && updatedAtMs > staleCutoff) {
      // Recently touched — likely still being actively dispatched by a live request.
      continue
    }

    const { data: pendingRows, error: pendingErr } = await supabase
      .from('blast_queue')
      .select('id, recipient_email, recipient_data, assigned_mailbox')
      .eq('campaign_id', campaign.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(batchSize)

    if (pendingErr) {
      console.error(`[blast-resume] Failed to load pending queue for campaign ${campaign.id}:`, pendingErr)
      continue
    }

    if (!pendingRows || pendingRows.length === 0) {
      // Nothing left to send — the campaign just never got marked completed.
      await markCampaignStatus(campaign.id, 'completed')
      results.push({
        campaignId: campaign.id,
        campaignName: campaign.name,
        pendingFound: 0,
        sent: 0,
        failed: 0,
        blockedByWarmup: 0,
        finalStatus: 'completed',
      })
      continue
    }

    const throttling: DirectBlastThrottling = campaign.throttling || {
      minDelaySeconds: 20,
      maxDelaySeconds: 45,
      maxPerHour: 180,
    }
    const fallbackMailbox = process.env.SMTP_USER || `dispatch@${campaign.domain}`

    // Group pending rows by whichever mailbox they were assigned to — when a campaign
    // has multiple sending mailboxes, each one paces and warms up independently, so
    // they're dispatched as separate concurrent workers rather than one shared queue.
    const rowsByMailbox = new Map<string, typeof pendingRows>()
    for (const row of pendingRows) {
      const mailbox = row.assigned_mailbox || fallbackMailbox
      const bucket = rowsByMailbox.get(mailbox)
      if (bucket) bucket.push(row)
      else rowsByMailbox.set(mailbox, [row])
    }

    let totalSent = 0
    let totalFailed = 0
    let totalBlocked = 0

    await Promise.all(
      Array.from(rowsByMailbox.entries()).map(async ([mailbox, rows]) => {
        const warmupCheck = await checkWarmupAllowed(mailbox, rows.length)
        const rowsToSend = rows.slice(0, warmupCheck.allowed)
        totalBlocked += warmupCheck.blocked + (rows.length - rowsToSend.length)

        for (const row of rowsToSend) {
          const mergeData = (row.recipient_data as Record<string, string>) || {}
          const outcome = await sendOneTrackedEmail({
            campaignId: campaign.id,
            domain: campaign.domain,
            subject: campaign.subject,
            bodyTemplate: campaign.body_template,
            recipientEmail: row.recipient_email,
            mergeData,
            sendingMailbox: mailbox,
            trackOpens: throttling.trackOpens,
          })
          if (outcome === 'sent') totalSent += 1
          else totalFailed += 1

          await updateCampaignCounts(campaign.id, totalSent, totalFailed)
          await new Promise((resolve) => setTimeout(resolve, jitterDelayMs(throttling)))
        }
      })
    )

    const finalStatus = totalBlocked > 0 ? 'paused' : 'completed'
    await markCampaignStatus(campaign.id, finalStatus)

    results.push({
      campaignId: campaign.id,
      campaignName: campaign.name,
      pendingFound: pendingRows.length,
      sent: totalSent,
      failed: totalFailed,
      blockedByWarmup: totalBlocked,
      finalStatus,
    })
  }

  return results
}

export interface MailboxPoolUpdateResult {
  ok: boolean
  reassigned: number
  perMailbox: Record<string, number>
}

/**
 * Adds one or more mailboxes to a campaign's sending pool and rebalances every
 * still-pending recipient across the new pool round-robin. Already-sent recipients
 * keep their original assigned_mailbox for an accurate send history — only the
 * undispatched remainder gets divided up.
 */
export async function redistributeMailboxPool(
  campaignId: string,
  mailboxes: string[]
): Promise<MailboxPoolUpdateResult> {
  if (!supabase || !isValidUuid(campaignId)) {
    return { ok: false, reassigned: 0, perMailbox: {} }
  }

  const pool = Array.from(new Set(mailboxes.map((m) => m.toLowerCase().trim()).filter(Boolean)))
  if (pool.length === 0) {
    return { ok: false, reassigned: 0, perMailbox: {} }
  }

  const { data: campaignRow } = await supabase
    .from('campaigns')
    .select('throttling')
    .eq('id', campaignId)
    .single()

  await supabase
    .from('campaigns')
    .update({
      throttling: { ...(campaignRow?.throttling || {}), selectedMailboxes: pool },
      updated_at: new Date().toISOString(),
    })
    .eq('id', campaignId)

  const { data: pendingRows, error } = await supabase
    .from('blast_queue')
    .select('id')
    .eq('campaign_id', campaignId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error || !pendingRows || pendingRows.length === 0) {
    return { ok: true, reassigned: 0, perMailbox: Object.fromEntries(pool.map((m) => [m, 0])) }
  }

  const idsByMailbox = new Map<string, string[]>(pool.map((m) => [m, []]))
  pendingRows.forEach((row, i) => {
    idsByMailbox.get(pool[i % pool.length])!.push(row.id)
  })

  const perMailbox: Record<string, number> = {}
  const CHUNK_SIZE = 500

  for (const [mailbox, ids] of idsByMailbox) {
    perMailbox[mailbox] = ids.length
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE)
      await supabase.from('blast_queue').update({ assigned_mailbox: mailbox }).in('id', chunk)
    }
  }

  return { ok: true, reassigned: pendingRows.length, perMailbox }
}

async function recordBlastResult(
  campaignId: string,
  recipientEmail: string,
  status: 'sent' | 'failed',
  errorMessage?: string
): Promise<void> {
  if (!supabase) return
  try {
    let query = supabase
      .from('blast_queue')
      .update({
        status,
        sent_at: status === 'sent' ? new Date().toISOString() : null,
        error_message: errorMessage ?? null,
      })
      .eq('recipient_email', recipientEmail)
      .eq('status', 'pending')

    if (isValidUuid(campaignId)) {
      query = query.eq('campaign_id', campaignId)
    }

    await query
  } catch (err) {
    console.error('[blast-worker] Failed to record blast_queue result:', err)
  }
}

async function updateCampaignCounts(campaignId: string, sentCount: number, bouncedCount: number): Promise<void> {
  if (!supabase || !isValidUuid(campaignId)) return
  try {
    const { count: totalSent } = await supabase
      .from('blast_queue')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .in('status', ['sent', 'opened', 'clicked'])

    const { count: totalFailed } = await supabase
      .from('blast_queue')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .eq('status', 'failed')

    const { count: totalOpened } = await supabase
      .from('blast_queue')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .in('status', ['opened', 'clicked'])

    await supabase
      .from('campaigns')
      .update({
        sent_count: totalSent ?? sentCount,
        // A successful sendMail() call means the recipient's mail server accepted the
        // message — the closest signal this direct-SMTP pipeline has to "delivered."
        // This was never being written before, so the dashboard's delivered/inboxed
        // count sat at 0 regardless of how many sends actually succeeded. Any later
        // hard bounce is reconciled separately by the async bounce-scanner into
        // bounced_count, not retroactively subtracted here.
        delivered_count: totalSent ?? sentCount,
        bounced_count: totalFailed ?? bouncedCount,
        opened_count: totalOpened ?? 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', campaignId)
  } catch (err) {
    console.error('[blast-worker] Failed to update campaign counts:', err)
  }
}

async function markCampaignStatus(campaignId: string, status: 'completed' | 'paused' | 'running'): Promise<void> {
  if (!supabase || !isValidUuid(campaignId)) return
  try {
    await supabase
      .from('campaigns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
  } catch (err) {
    console.error('[blast-worker] Failed to mark campaign status:', err)
  }
}

