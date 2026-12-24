import 'server-only'

import { supabase, insertSuppressionItem } from '@/lib/supabase'
import { blocklistSubscriber } from '@/lib/listmonk'
import { recordBounceOrComplaint } from '@/lib/warmup-guard'
import { getDomainPostmasterData } from './postmaster-service'

/**
 * ARF (Abuse Reporting Format) & Spam Complaint Tracker
 *
 * Implements RFC 5965 / RFC 6522 Feedback Loop (FBL) parsing for ISP complaints
 * (Yahoo FBL, Microsoft JMRP/SNDS, Comcast, etc.) and integrates domain-level
 * Google Postmaster spam-rate telemetry into the bounce-guard circuit breaker.
 */

export interface ArfReportFields {
  feedbackType?: string
  recipient?: string
  originalFrom?: string
  arrivalDate?: string
  userAgent?: string
}

export interface ComplaintHit {
  mailbox: string
  recipient: string
  feedbackType: string
  subject?: string
}

export interface DomainComplaintStatus {
  domain: string
  recordedComplaints: number
  postmasterSpamRatePercent: number | null
  effectiveComplaintRatePercent: number
  circuitBreakerTripped: boolean
  warning: boolean
  reason?: string
}

/**
 * Parses RFC 5965 message/feedback-report fields from text or attachment.
 */
export function extractArfFields(text: string): ArfReportFields {
  const feedbackTypeMatch = text.match(/Feedback-Type:\s*([^\r\n;]+)/i)
  const recipientMatch = text.match(/(?:Original-Rcpt-To|Removal-Recipient):\s*(?:rfc822;\s*)?<?([^\s>\r\n]+)>?/i)
  const originalFromMatch = text.match(/Original-Mail-From:\s*(?:rfc822;\s*)?<?([^\s>\r\n]+)>?/i)
  const arrivalDateMatch = text.match(/Arrival-Date:\s*([^\r\n]+)/i)
  const userAgentMatch = text.match(/User-Agent:\s*([^\r\n]+)/i)

  return {
    feedbackType: feedbackTypeMatch?.[1]?.trim().toLowerCase(),
    recipient: recipientMatch?.[1]?.trim().toLowerCase(),
    originalFrom: originalFromMatch?.[1]?.trim().toLowerCase(),
    arrivalDate: arrivalDateMatch?.[1]?.trim(),
    userAgent: userAgentMatch?.[1]?.trim(),
  }
}

/**
 * Classifies an incoming message as bounce, spam complaint, or other.
 */
export function classifyMessageContent(params: {
  fromAddress: string
  subject: string
  contentType?: string
  bodyText?: string
}): 'bounce' | 'complaint' | 'other' {
  const from = params.fromAddress.toLowerCase()
  const subj = params.subject.toLowerCase()
  const cType = (params.contentType || '').toLowerCase()
  const body = (params.bodyText || '').toLowerCase()

  // 1. Explicit ARF feedback report content type
  if (cType.includes('feedback-report') || body.includes('feedback-type: abuse')) {
    return 'complaint'
  }

  // 2. FBL / Abuse senders and subjects
  if (
    from.includes('fbl') ||
    from.includes('abuse') ||
    from.includes('feedback') ||
    subj.includes('spam complaint') ||
    subj.includes('abuse report') ||
    subj.includes('junk mail reporting') ||
    subj.includes('jmrp')
  ) {
    return 'complaint'
  }

  // 3. Standard DSN Bounce
  if (
    from.includes('mailer-daemon') ||
    from.includes('postmaster') ||
    subj.includes('undeliver') ||
    subj.includes('delivery status notification') ||
    subj.includes('returned mail') ||
    subj.includes('failure notice')
  ) {
    return 'bounce'
  }

  return 'other'
}

/**
 * Correlates a complaint recipient to the originating blast_queue campaign,
 * records the suppression, blocklists in Listmonk, and updates the campaign counter.
 */
export async function processComplaintHit(hit: ComplaintHit, sendingDomain?: string): Promise<{
  suppressed: boolean
  campaignCorrelated: boolean
}> {
  const recipient = hit.recipient.toLowerCase().trim()
  const mailbox = hit.mailbox.toLowerCase().trim()
  const domain = sendingDomain || (mailbox.includes('@') ? mailbox.split('@')[1] : 'gateways.global')

  let suppressed = false
  let campaignCorrelated = false

  // 1. Add to Supabase suppression list with reason: 'complaint'
  try {
    await insertSuppressionItem({
      domain,
      email: recipient,
      reason: 'complaint',
    })
    suppressed = true
  } catch (err) {
    console.error('[complaint-tracker] Suppression insert error:', err)
  }

  // 2. Blocklist in Listmonk
  try {
    await blocklistSubscriber(recipient)
  } catch (err) {
    console.error('[complaint-tracker] Listmonk blocklist error:', err)
  }

  // 3. Record in warmup guard counter
  try {
    await recordBounceOrComplaint(mailbox, 'complaint')
  } catch (err) {
    console.error('[complaint-tracker] Warmup counter error:', err)
  }

  // 4. Correlate with blast_queue and update campaign
  if (supabase) {
    try {
      const { data: queueRow, error: readError } = await supabase
        .from('blast_queue')
        .select('id, campaign_id')
        .eq('recipient_email', recipient)
        .eq('status', 'sent')
        .order('sent_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (readError) throw readError
      if (queueRow?.campaign_id) {
        const { error: markError } = await supabase.from('blast_queue')
          .update({ complained_at: new Date().toISOString() })
          .eq('id', queueRow.id).is('complained_at', null)
        if (markError) throw markError
        const { count, error } = await supabase.from('blast_queue')
          .select('id', { count: 'exact', head: true })
          .eq('campaign_id', queueRow.campaign_id).not('complained_at', 'is', null)
        if (error) throw error
        if (count === null) throw new Error('Missing complaint count')
        const { error: updateError } = await supabase.from('campaigns')
          .update({ complaint_count: count }).eq('id', queueRow.campaign_id)
        if (updateError) throw updateError
        campaignCorrelated = true
      }
    } catch (err) {
      console.error('[complaint-tracker] Campaign correlation error:', err)
    }
  }

  return { suppressed, campaignCorrelated }
}

/**
 * Returns comprehensive complaint telemetry for a domain, combining
 * local recorded complaints and Google Postmaster Tools spam rate.
 */
export async function evaluateDomainComplaintStatus(
  domain: string,
  thresholdMaxComplaintPercent = 0.3
): Promise<DomainComplaintStatus> {
  const postmaster = await getDomainPostmasterData(domain)
  const postmasterSpamRatePercent = postmaster?.spamRate !== null && postmaster?.spamRate !== undefined
    ? Number((postmaster.spamRate * 100).toFixed(2))
    : null

  // Fetch recorded complaints from Supabase suppression list for this domain
  let recordedComplaints = 0
  if (supabase) {
    try {
      const { count } = await supabase
        .from('suppression_list')
        .select('*', { count: 'exact', head: true })
        .eq('domain', domain)
        .eq('reason', 'complaint')
      recordedComplaints = count || 0
    } catch {
      // Fallback
    }
  }

  const effectiveComplaintRatePercent = postmasterSpamRatePercent ?? 0

  // Google 2026 rule: 0.3% is the hard limit that triggers Gmail domain penalty.
  // 0.1% is the early warning threshold where step-back or ramp freeze is required.
  const circuitBreakerTripped =
    effectiveComplaintRatePercent >= thresholdMaxComplaintPercent ||
    postmaster?.reputation === 'BAD'

  const warning =
    !circuitBreakerTripped &&
    (effectiveComplaintRatePercent >= 0.1 || postmaster?.reputation === 'LOW')

  let reason: string | undefined
  if (circuitBreakerTripped) {
    if (postmaster?.reputation === 'BAD') {
      reason = `Google Postmaster reputation is BAD for ${domain}. Circuit breaker paused sending.`
    } else {
      reason = `Spam complaint rate (${effectiveComplaintRatePercent}%) exceeds maximum ceiling (${thresholdMaxComplaintPercent}%). Circuit breaker paused sending.`
    }
  } else if (warning) {
    reason = `Spam complaint rate (${effectiveComplaintRatePercent}%) is in caution zone (>= 0.1%). Hold ramp escalation.`
  }

  return {
    domain,
    recordedComplaints,
    postmasterSpamRatePercent,
    effectiveComplaintRatePercent,
    circuitBreakerTripped,
    warning,
    reason,
  }
}
