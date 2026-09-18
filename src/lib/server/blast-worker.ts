import 'server-only'

import { supabase, fetchLeads, insertBlastQueue, insertLeadRows, isValidUuid, type LeadRow } from '@/lib/supabase'
import { sendMail } from '@/lib/server/mailer'
import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'
import { checkWarmupAllowed, recordWarmupSent } from '@/lib/warmup-guard'

export interface DirectBlastThrottling {
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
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

  // Enforce warmup cap for today
  const warmupCheck = await checkWarmupAllowed(sendingMailbox, targetLeads.length)
  const leadsToSend = targetLeads.slice(0, warmupCheck.allowed)

  let sent = 0
  let bounced = 0

  for (const lead of leadsToSend) {
    const mergeData = leadToRecord(lead)
    const resolvedSubject = interpolateVariables(resolveSpintax(subject), mergeData)
    const resolvedBody = interpolateVariables(resolveSpintax(bodyTemplate), mergeData)

    const trackingDomain = domain || 'gateways.global'
    const openPixelUrl = `https://${trackingDomain}/api/track/open?c=${encodeURIComponent(campaignId)}&r=${encodeURIComponent(lead.email)}`

    // Format body as HTML and wrap outbound links with click tracking
    let formattedHtml = resolvedBody.includes('<')
      ? resolvedBody
      : resolvedBody
          .split('\n')
          .map((p) => (p.trim() ? `<p style="margin: 0 0 12px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b;">${p}</p>` : '<br/>'))
          .join('')

    formattedHtml = formattedHtml.replace(
      /href="(https?:\/\/[^"]+)"/gi,
      (match, destUrl) => {
        if (destUrl.includes('/api/track/')) return match
        const clickUrl = `https://${trackingDomain}/api/track/click?c=${encodeURIComponent(campaignId)}&r=${encodeURIComponent(lead.email)}&u=${encodeURIComponent(destUrl)}`
        return `href="${clickUrl}"`
      }
    )

    // Inject invisible 1x1 tracking pixel
    formattedHtml += `<img src="${openPixelUrl}" width="1" height="1" alt="" style="display:none !important; width:1px !important; height:1px !important;" />`

    try {
      await sendMail({
        to: lead.email,
        subject: resolvedSubject,
        html: formattedHtml,
        text: resolvedBody,
        from: sendingMailbox,
      })
      sent += 1
      await recordBlastResult(campaignId, lead.email, 'sent')
      await recordWarmupSent(sendingMailbox, 1)
    } catch (err) {
      bounced += 1
      await recordBlastResult(campaignId, lead.email, 'failed', err instanceof Error ? err.message : String(err))
    }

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

