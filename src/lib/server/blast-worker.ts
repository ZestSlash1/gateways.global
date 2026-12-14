import 'server-only'

import {
  supabase,
  fetchLeads,
  fetchSuppressedEmails,
  insertBlastQueue,
  insertLeadRows,
  insertSuppressionItem,
  isValidUuid,
  type LeadRow,
} from '@/lib/supabase'
import { sendMail } from '@/lib/server/mailer'
import { sendTimeVerdict } from '@/lib/server/send-time-verify'
import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'
import { checkWarmupAllowed, recordWarmupSent } from '@/lib/warmup-guard'
import { sendWindowAllowance } from '@/lib/send-window'
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl, getPublicBaseUrl, refreshLinkDomains } from '@/lib/server/unsubscribe-link'
import { feedbackIdHeader, isMicrosoftConsumerAddress, skipMicrosoftConsumer } from '@/lib/send-policy'

export interface DirectBlastThrottling {
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
  /** Stored alongside pacing in campaigns.throttling (like selectedMailboxes) so the resume worker sees it too. */
  trackOpens?: boolean
  bypassSendWindow?: boolean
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
  /** Sending pool: recipients are assigned round-robin and each mailbox drains its share under its own warmup cap. */
  fromMailboxes?: string[]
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
  const pool = Array.from(
    new Set(
      [...(input.fromMailboxes || []), input.fromMailbox]
        .filter((m): m is string => Boolean(m))
        .map((m) => m.toLowerCase().trim())
    )
  )
  if (pool.length === 0) {
    // Never fall back to SMTP_USER: that sent from a mailbox nobody chose.
    console.error(`[blast-worker] Campaign ${campaignId} has no sending mailboxes; not sending.`)
    await markCampaignStatus(campaignId, 'paused')
    return
  }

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

  // Queue all intended recipients in blast_queue, spread round-robin across the pool
  const queued = targetLeads.map((lead, i) => ({
    campaign_id: campaignId,
    recipient_email: lead.email,
    recipient_data: leadToRecord(lead),
    status: 'pending' as const,
    assigned_mailbox: pool[i % pool.length],
  }))
  await insertBlastQueue(queued)
  // Inbox placement probes go out daily inside the send window
  // (/api/cron/inbox-placement-scan), rendered exactly like lead mail.

  // Each mailbox drains its own share under its own warmup cap, concurrently.
  const byMailbox = new Map<string, typeof queued>()
  for (const row of queued) {
    const bucket = byMailbox.get(row.assigned_mailbox)
    if (bucket) bucket.push(row)
    else byMailbox.set(row.assigned_mailbox, [row])
  }
  await Promise.all(
    Array.from(byMailbox.entries()).map(([mailbox, rows]) =>
      drainMailbox({ campaignId, domain, subject, bodyTemplate, throttling, mailbox, rows })
    )
  )

  await markCampaignStatus(campaignId, await nextCampaignStatus(campaignId))
}

/**
 * After a drain pass: 'completed' once nothing is pending, otherwise stay
 * 'running' so /api/cron/resume-blasts keeps dripping the remainder out as
 * each mailbox's warmup allowance refreshes. (This used to set 'paused'
 * when the day's cap was hit -- and the resume job only picks up 'running'
 * campaigns, so a warmup-limited campaign never sent another email.) A
 * campaign paused by the user or bounce-guard mid-drain stays paused.
 */
async function nextCampaignStatus(campaignId: string): Promise<'completed' | 'running' | 'paused'> {
  if (!supabase || !isValidUuid(campaignId)) return 'completed'
  const { data: campaign } = await supabase.from('campaigns').select('status').eq('id', campaignId).maybeSingle()
  if (campaign && campaign.status !== 'running') return campaign.status === 'completed' ? 'completed' : 'paused'
  const { count } = await supabase
    .from('blast_queue')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)
    .eq('status', 'pending')
  return (count ?? 0) > 0 ? 'running' : 'completed'
}

async function isCampaignRunning(campaignId: string): Promise<boolean> {
  if (!supabase || !isValidUuid(campaignId)) return true
  const { data } = await supabase.from('campaigns').select('status').eq('id', campaignId).maybeSingle()
  return !data || data.status === 'running'
}

/**
 * Sends one mailbox's share of a campaign's pending rows, up to today's
 * warmup allowance, pacing with jitter. Stops early if the campaign is paused
 * (by the user or bounce-guard) while it runs.
 */
async function drainMailbox(input: {
  campaignId: string
  domain: string
  subject: string
  bodyTemplate: string
  throttling: DirectBlastThrottling
  mailbox: string
  rows: { recipient_email: string; recipient_data: unknown }[]
}): Promise<{ sent: number; failed: number; blocked: number }> {
  const { campaignId, throttling, mailbox, rows } = input
  // A paused mailbox (e.g. a domain resting after a reputation hit) must not
  // send, even for campaigns queued before it was paused. Its rows stay
  // pending and can be moved to another mailbox via the mailbox pool.
  if (supabase) {
    const { data: mb } = await supabase.from('mailboxes').select('status').eq('email', mailbox).maybeSingle()
    if (mb?.status === 'paused') {
      console.warn(`[blast-worker] ${mailbox} is paused; leaving its ${rows.length} queued rows pending.`)
      return { sent: 0, failed: 0, blocked: rows.length }
    }
  }
  const warmupCheck = await checkWarmupAllowed(mailbox, rows.length)
  await refreshLinkDomains()
  // Pace today's cap across the send window (US weekdays, 16:00 IST to 15:00
  // Pacific) rather than sending it all at the UTC rollover. The 5-minute
  // resume job sends whatever has come due since the last tick.
  const windowAllowed = sendWindowAllowance({
    cap: warmupCheck.cap,
    sentToday: warmupCheck.sentToday,
    bypassSendWindow: throttling?.bypassSendWindow,
  })
  const rowsToSend = rows.slice(0, Math.min(warmupCheck.allowed, windowAllowed))
  let sent = 0
  let failed = 0

  for (const row of rowsToSend) {
    if (!(await isCampaignRunning(campaignId))) break
    // Re-checked per send: the up-front allowance was computed before the
    // domain's other mailboxes (draining in parallel) used their share.
    if ((await checkWarmupAllowed(mailbox, 1)).allowed < 1) break

    // Outlook.com/Hotmail silently drop mail from this server's network; see send-policy.ts.
    if (skipMicrosoftConsumer() && isMicrosoftConsumerAddress(row.recipient_email)) {
      await dropPendingRow(campaignId, row.recipient_email, 'Microsoft consumer mailbox (silently dropped from this network)')
      continue
    }

    // Campaigns drip over days or weeks under warmup caps, so someone can
    // unsubscribe or hard-bounce after being queued. Checked per send; a
    // lookup error stops this drain (fail closed) rather than sending blind.
    let suppressedReason: string | undefined
    try {
      suppressedReason = (await fetchSuppressedEmails([row.recipient_email])).get(row.recipient_email.toLowerCase())
    } catch (err) {
      console.error('[blast-worker] Suppression check failed; pausing this drain:', err)
      break
    }
    if (suppressedReason) {
      await dropPendingRow(campaignId, row.recipient_email, `suppressed (${suppressedReason})`)
      continue
    }

    // The mailbox check happens here, not on the whole upload: see send-time-verify.ts.
    const verdict = await sendTimeVerdict(row.recipient_email)
    if (verdict?.stopDrain) {
      // No verifier answer at all (not configured / outage): keep this and
      // later rows pending rather than sending unverified or dropping them.
      console.warn(`[blast-worker] Pausing ${mailbox} drain: ${verdict.reason}`)
      break
    }
    if (verdict) {
      if (verdict.suppress) {
        // A mailbox that doesn't exist would hard-bounce; suppressing it
        // keeps every later campaign from trying it again.
        await insertSuppressionItem({
          domain: input.domain,
          email: row.recipient_email,
          reason: 'hard_bounce',
          campaign_id: isValidUuid(campaignId) ? campaignId : null,
        })
      }
      await dropPendingRow(campaignId, row.recipient_email, `failed the send-time mailbox check (${verdict.reason})`)
      continue
    }

    const outcome = await sendOneTrackedEmail({
      campaignId,
      domain: input.domain,
      subject: input.subject,
      bodyTemplate: input.bodyTemplate,
      recipientEmail: row.recipient_email,
      mergeData: (row.recipient_data as Record<string, string>) || {},
      sendingMailbox: mailbox,
      trackOpens: throttling.trackOpens,
    })
    if (outcome === 'sent') sent += 1
    else failed += 1

    await updateCampaignCounts(campaignId)
    await refreshTodaySendStats(input.domain)
    await new Promise((resolve) => setTimeout(resolve, jitterDelayMs(throttling)))
  }

  return { sent, failed, blocked: rows.length - sent - failed }
}

export interface MailboxPersona {
  sender_name: string
  sender_first_name: string
  sender_title: string
  sender_email: string
  signature: string
  sender_signature: string
}

const personaCache = new Map<string, { persona: MailboxPersona; expiresAt: number }>()

/**
 * Resolves the persona (Dot name, title, signature) assigned to a given mailbox.
 * Uses cached fleet_agents / mailboxes records or falls back to standard user-part formatting.
 */
export async function getPersonaForMailbox(sendingMailbox: string): Promise<MailboxPersona> {
  const mbClean = (sendingMailbox || '').trim().toLowerCase()
  const cached = personaCache.get(mbClean)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.persona
  }

  let persona: MailboxPersona | null = null

  if (supabase) {
    try {
      const { data: mb } = await supabase
        .from('mailboxes')
        .select('id, email')
        .ilike('email', mbClean)
        .maybeSingle()

      if (mb?.id) {
        const { data: agent } = await supabase
          .from('fleet_agents')
          .select('dot_id, display_name, title, signature_html')
          .eq('mailbox_id', mb.id)
          .maybeSingle()

        if (agent) {
          const displayName = agent.display_name || mbClean.split('@')[0]
          const title = agent.title || ''
          const signature =
            agent.signature_html ||
            `<br>Best regards,<br><b>${displayName}</b>${title ? `<br><i>${title}</i>` : ''}`
          persona = {
            sender_name: displayName,
            sender_first_name: displayName.split(/\s+/)[0] || displayName,
            sender_title: title,
            sender_email: mbClean,
            signature,
            sender_signature: signature,
          }
        }
      }
    } catch (err) {
      console.warn(`[blast-worker] Failed to load persona for ${mbClean}:`, err)
    }
  }

  if (!persona) {
    const userPart = mbClean.split('@')[0] || 'Outreach'
    const displayName = userPart
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
    const signature = `<br>Best regards,<br><b>${displayName}</b>`
    persona = {
      sender_name: displayName,
      sender_first_name: displayName.split(/\s+/)[0] || displayName,
      sender_title: '',
      sender_email: mbClean,
      signature,
      sender_signature: signature,
    }
  }

  personaCache.set(mbClean, { persona, expiresAt: Date.now() + 5 * 60 * 1000 })
  return persona
}

/**
 * Ensures that mergeData includes signature and sender_name, falling back to
 * the mailbox persona so that every email sent through a Dot/mailbox always signs cleanly.
 */
export async function ensurePersonaMergeData(
  mergeData: Record<string, string> = {},
  sendingMailbox: string
): Promise<Record<string, string>> {
  const hasSignature = Boolean(mergeData.signature || mergeData.sender_signature)
  const hasSenderName = Boolean(mergeData.sender_name)

  if (hasSignature && hasSenderName) {
    return mergeData
  }

  const persona = await getPersonaForMailbox(sendingMailbox)
  return {
    ...persona,
    ...mergeData,
    signature: mergeData.signature || mergeData.sender_signature || persona.signature,
    sender_signature: mergeData.sender_signature || mergeData.signature || persona.sender_signature,
    sender_name: mergeData.sender_name || persona.sender_name,
    sender_first_name: mergeData.sender_first_name || persona.sender_first_name,
    sender_title: mergeData.sender_title || persona.sender_title,
    sender_email: mergeData.sender_email || persona.sender_email,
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
  const { campaignId, recipientEmail, sendingMailbox } = input
  try {
    const enrichedMergeData = await ensurePersonaMergeData(input.mergeData, sendingMailbox)
    await sendMail({ to: recipientEmail, from: sendingMailbox, ...renderCampaignEmail({ ...input, mergeData: enrichedMergeData }) })
    await recordBlastResult(campaignId, recipientEmail, 'sent')
    await recordWarmupSent(sendingMailbox, 1)
    return 'sent'
  } catch (err) {
    await recordBlastResult(campaignId, recipientEmail, 'failed', err instanceof Error ? err.message : String(err))
    return 'failed'
  }
}

/**
 * Public export for sending an individual email for a recipient with automatic persona signature fallback.
 */
export async function sendEmailForRecipient(input: {
  campaignId: string
  domain: string
  subject: string
  bodyTemplate: string
  recipientEmail: string
  mergeData: Record<string, string>
  sendingMailbox: string
  trackOpens?: boolean
}): Promise<'sent' | 'failed'> {
  return sendOneTrackedEmail(input)
}

/** Real text/plain alternative: a template written as HTML must not put tags in the text part. */
export function htmlToPlainText(body: string): string {
  if (!body.includes('<')) return body
  return body
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n')
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, url, label) => (label.trim() === url ? url : `${label.trim()} (${url})`))
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Builds the exact message a recipient gets: spintax, merge fields, signed
 * unsubscribe link + one-click headers, click tracking, optional open pixel.
 * Shared with the inbox placement probes so they test what leads receive.
 */
export function renderCampaignEmail(input: {
  campaignId: string
  subject: string
  bodyTemplate: string
  recipientEmail: string
  mergeData: Record<string, string>
  sendingMailbox: string
  trackOpens?: boolean
  /** Off by default: redirect-wrapped links are a spam signal for cold mail. */
  trackClicks?: boolean
}): { subject: string; html: string; text: string; headers: Record<string, string> } {
  const { campaignId, subject, bodyTemplate, recipientEmail, sendingMailbox, trackOpens = false, trackClicks = false } = input

  // Templates reference the opt-out link via {{UnsubscribeURL}} (see the
  // preflight compliance check); give every recipient their own signed link.
  const unsubscribeUrl = buildUnsubscribeUrl(recipientEmail, campaignId, sendingMailbox)

  const fallbackName = (input.mergeData?.sender_name || sendingMailbox.split('@')[0] || 'Outreach')
    .replace(/[._-]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
  const fallbackSig =
    input.mergeData?.signature ||
    input.mergeData?.sender_signature ||
    `<br>Best regards,<br><b>${fallbackName}</b>`

  const mergeData = {
    sender_name: fallbackName,
    sender_first_name: fallbackName.split(/\s+/)[0] || fallbackName,
    signature: fallbackSig,
    sender_signature: fallbackSig,
    ...input.mergeData,
    UnsubscribeURL: unsubscribeUrl,
    unsubscribe_url: unsubscribeUrl,
  }

  const resolvedSubject = interpolateVariables(resolveSpintax(subject), mergeData)
  const resolvedBody = interpolateVariables(resolveSpintax(bodyTemplate), mergeData)

  const trackingBase = getPublicBaseUrl(sendingMailbox)

  let formattedHtml = resolvedBody.includes('<')
    ? resolvedBody
    : resolvedBody
        .split('\n')
        .map((p) => (p.trim() ? `<p style="margin: 0 0 12px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b;">${p}</p>` : '<br/>'))
        .join('')

  if (trackClicks) formattedHtml = formattedHtml.replace(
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

  let plainText = htmlToPlainText(resolvedBody)
  if (!formattedHtml.includes('/api/unsubscribe')) {
    const unsubFooterHtml = `<p style="margin: 24px 0 0 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; line-height: 1.4; color: #64748b;">If you prefer not to receive future emails, you can <a href="${unsubscribeUrl}" style="color: #64748b; text-decoration: underline;">Unsubscribe</a>.</p>`
    if (/<\/body>/i.test(formattedHtml)) {
      formattedHtml = formattedHtml.replace(/<\/body>/i, `${unsubFooterHtml}</body>`)
    } else {
      formattedHtml += unsubFooterHtml
    }
  }
  if (!plainText.includes('/api/unsubscribe')) {
    plainText = `${plainText}\n\nUnsubscribe: ${unsubscribeUrl}`.trim()
  }

  return {
    subject: resolvedSubject,
    html: formattedHtml,
    text: plainText,
    headers: {
      ...buildListUnsubscribeHeaders(recipientEmail, campaignId, sendingMailbox),
      'Feedback-ID': feedbackIdHeader(campaignId, sendingMailbox),
    },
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

    const outcomes = await Promise.all(
      Array.from(rowsByMailbox.entries()).map(([mailbox, rows]) =>
        drainMailbox({
          campaignId: campaign.id,
          domain: campaign.domain,
          subject: campaign.subject,
          bodyTemplate: campaign.body_template,
          throttling,
          mailbox,
          rows,
        })
      )
    )
    const totalSent = outcomes.reduce((n, o) => n + o.sent, 0)
    const totalFailed = outcomes.reduce((n, o) => n + o.failed, 0)
    const totalBlocked = outcomes.reduce((n, o) => n + o.blocked, 0)

    const finalStatus = await nextCampaignStatus(campaign.id)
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

  // Page through all pending rows: a single select is capped at 1,000 rows,
  // which left everything past the first 1,000 on the old mailbox.
  const pendingRows: { id: string }[] = []
  let error: unknown = null
  for (let from = 0; ; from += 1000) {
    const page = await supabase
      .from('blast_queue')
      .select('id')
      .eq('campaign_id', campaignId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .range(from, from + 999)
    if (page.error) {
      error = page.error
      break
    }
    pendingRows.push(...(page.data || []))
    if (!page.data || page.data.length < 1000) break
  }

  if (error || pendingRows.length === 0) {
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

async function updateCampaignCounts(campaignId: string): Promise<void> {
  if (!supabase || !isValidUuid(campaignId)) return
  // Count errors throw: writing 0s over the real totals blinded bounce-guard.
  const count = async (filter: (q: any) => any) => {
    const { count, error } = await filter(
      supabase!.from('blast_queue').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId)
    )
    if (error) throw error
    return (count as number | null) ?? 0
  }
  try {
    // 'bounced' rows were accepted for delivery and later bounced (found by
    // bounce-scanner); 'failed' were rejected at submission. Both count as
    // bounces. Opens/clicks come from the tracking timestamps (unique
    // recipients); 'opened'/'clicked' statuses are from older rows.
    const [delivered, bounced, opened, clicked] = await Promise.all([
      count((q) => q.in('status', ['sent', 'opened', 'clicked'])),
      count((q) => q.in('status', ['bounced', 'failed'])),
      count((q) => q.or('opened_at.not.is.null,status.in.(opened,clicked)')),
      count((q) => q.or('clicked_at.not.is.null,status.eq.clicked')),
    ])
    const { error } = await supabase
      .from('campaigns')
      .update({
        sent_count: delivered + bounced,
        delivered_count: delivered,
        bounced_count: bounced,
        opened_count: opened,
        clicked_count: clicked,
        updated_at: new Date().toISOString(),
      })
      .eq('id', campaignId)
    if (error) throw error
  } catch (err) {
    console.error('[blast-worker] Failed to update campaign counts:', err)
  }
}

/**
 * Recounts today's send_stats row from blast_queue. Nothing wrote send_stats
 * before, so the dashboard's "Emails Sent" and performance chart never moved
 * -- and since deleting a campaign deletes its queue rows, its history was
 * lost. An exact recount (not an increment) stays correct with several
 * mailboxes sending at once; runs are serialized so the day's row is only
 * inserted once.
 */
let sendStatsChain: Promise<void> = Promise.resolve()
function refreshTodaySendStats(domain: string): Promise<void> {
  sendStatsChain = sendStatsChain.then(() => recountTodaySendStats(domain)).catch((err) => {
    console.error('[blast-worker] Failed to refresh send_stats:', err)
  })
  return sendStatsChain
}

async function recountTodaySendStats(domain: string): Promise<void> {
  if (!supabase) return
  const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`
  const countSentToday = async (statuses: string[]) => {
    const { count, error } = await supabase!
      .from('blast_queue')
      .select('id', { count: 'exact', head: true })
      .in('status', statuses)
      .gte('sent_at', dayStart)
    if (error) throw error
    return count ?? 0
  }
  const [delivered, bounced] = await Promise.all([
    countSentToday(['sent', 'opened', 'clicked']),
    countSentToday(['bounced', 'failed']),
  ])

  const { data: existing, error } = await supabase
    .from('send_stats')
    .select('id, sent_count, delivered_count, bounced_count')
    .eq('domain', domain)
    .gte('created_at', dayStart)
    .order('created_at', { ascending: true })
    .limit(1)
  if (error) throw error
  const row = existing?.[0]
  // Never lower the day's numbers: deleting a campaign deletes its queue rows,
  // which would otherwise erase what was already sent today.
  const values = {
    sent_count: Math.max(delivered + bounced, row?.sent_count ?? 0),
    delivered_count: Math.max(delivered, row?.delivered_count ?? 0),
    bounced_count: Math.max(bounced, row?.bounced_count ?? 0),
  }
  const { error: writeError } = row
    ? await supabase.from('send_stats').update(values).eq('id', row.id)
    : await supabase.from('send_stats').insert({ domain, ...values })
  if (writeError) throw writeError
}

/** Removes a recipient's pending row (suppressed, or failed the mailbox check) so it's never sent or retried. */
async function dropPendingRow(campaignId: string, recipientEmail: string, why: string): Promise<void> {
  if (!supabase) return
  let query = supabase.from('blast_queue').delete().eq('recipient_email', recipientEmail).eq('status', 'pending')
  if (isValidUuid(campaignId)) query = query.eq('campaign_id', campaignId)
  const { error } = await query
  if (error) console.error('[blast-worker] Failed to drop pending row:', error)
  else console.log(`[blast-worker] Skipped ${recipientEmail}: ${why}`)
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

