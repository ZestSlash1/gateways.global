import 'server-only'

import { supabase, fetchLeads, insertBlastQueue, type LeadRow } from '@/lib/supabase'
import { sendMail } from '@/lib/server/mailer'
import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'

export interface DirectBlastThrottling {
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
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

  const leads = (await fetchLeads(domain)).filter((l) => l.status === 'active')
  const targetLeads = input.leadCount ? leads.slice(0, input.leadCount) : leads

  if (targetLeads.length === 0) {
    await markCampaignStatus(campaignId, 'completed')
    return
  }

  await insertBlastQueue(
    targetLeads.map((lead) => ({
      campaign_id: campaignId,
      recipient_email: lead.email,
      recipient_data: leadToRecord(lead),
      status: 'pending' as const,
    }))
  )

  let sent = 0
  let bounced = 0

  for (const lead of targetLeads) {
    const mergeData = leadToRecord(lead)
    const resolvedSubject = interpolateVariables(resolveSpintax(subject), mergeData)
    const resolvedBody = interpolateVariables(resolveSpintax(bodyTemplate), mergeData)

    try {
      await sendMail({
        to: lead.email,
        subject: resolvedSubject,
        html: resolvedBody.includes('<') ? resolvedBody : undefined,
        text: resolvedBody.includes('<') ? undefined : resolvedBody,
        from: input.fromMailbox,
      })
      sent += 1
      await recordBlastResult(campaignId, lead.email, 'sent')
    } catch (err) {
      bounced += 1
      await recordBlastResult(campaignId, lead.email, 'failed', err instanceof Error ? err.message : String(err))
    }

    await updateCampaignCounts(campaignId, sent, bounced)
    await new Promise((resolve) => setTimeout(resolve, jitterDelayMs(throttling)))
  }

  await markCampaignStatus(campaignId, 'completed')
}

async function recordBlastResult(
  campaignId: string,
  recipientEmail: string,
  status: 'sent' | 'failed',
  errorMessage?: string
): Promise<void> {
  if (!supabase) return
  try {
    await supabase
      .from('blast_queue')
      .update({
        status,
        sent_at: status === 'sent' ? new Date().toISOString() : null,
        error_message: errorMessage ?? null,
      })
      .eq('campaign_id', campaignId)
      .eq('recipient_email', recipientEmail)
      .eq('status', 'pending')
  } catch (err) {
    console.error('[blast-worker] Failed to record blast_queue result:', err)
  }
}

async function updateCampaignCounts(campaignId: string, sentCount: number, bouncedCount: number): Promise<void> {
  if (!supabase) return
  try {
    await supabase
      .from('campaigns')
      .update({ sent_count: sentCount, bounced_count: bouncedCount, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
  } catch (err) {
    console.error('[blast-worker] Failed to update campaign counts:', err)
  }
}

async function markCampaignStatus(campaignId: string, status: 'completed' | 'paused'): Promise<void> {
  if (!supabase) return
  try {
    await supabase
      .from('campaigns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
  } catch (err) {
    console.error('[blast-worker] Failed to mark campaign status:', err)
  }
}
