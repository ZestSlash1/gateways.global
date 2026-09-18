import 'server-only'

import { supabase } from '@/lib/supabase'
import { checkBlacklists, type BlacklistListing, type BlacklistCheckResult } from '@/lib/blacklist-check'

export interface SendingIpRecord {
  id: string
  ip_address: string
  label?: string
  created_at?: string
}

export interface IpReputationCheckResult {
  id?: string
  ipId: string
  ipAddress: string
  label?: string
  listed: boolean
  listings: BlacklistListing[]
  checkedAt: string
}

export interface MailboxReputationResult {
  mailboxId: string
  email: string
  provider?: string
  totalSent: number
  bounces: number
  complaints: number
  bounceRate: number // e.g. 1.5%
  complaintRate: number // e.g. 0.05%
  ipListed: boolean
  ipListings: BlacklistListing[]
  score: number // 0 to 100
  status: 'Good' | 'Needs Attention' | 'Listed'
  lastCheckedAt?: string
}

export interface VisitorReputationSummary {
  status: 'Good' | 'Needs Attention' | 'Listed'
  bounceRatePercent: number
  ipListed: boolean
  hasActiveBlacklist: boolean
  score: number
  mailboxesCount: number
}

/**
 * Calculates a composite reputation score (0 - 100) from real metrics:
 * - Clean DNSBL status (heaviest weighting)
 * - Bounce rate (breach if > 2.0%)
 * - Complaint rate (breach if > 0.1%)
 * Safe against division-by-zero on zero send history.
 */
export function calculateCompositeReputationScore(inputs: {
  bounceRate: number
  complaintRate: number
  ipListed: boolean
  totalSent?: number
}): number {
  const { bounceRate, complaintRate, ipListed, totalSent = 0 } = inputs

  // If no sends yet and clean IP, default to perfect 100
  if (totalSent === 0 && !ipListed) {
    return 100
  }

  let score = 100

  // 1. IP Blacklist penalty (instant severe penalty)
  if (ipListed) {
    score -= 45
  }

  // 2. Bounce rate penalty (acceptable baseline is <= 2.0%)
  if (bounceRate > 2.0) {
    const excess = bounceRate - 2.0
    score -= Math.min(30, excess * 6)
  } else if (bounceRate > 1.0) {
    score -= (bounceRate - 1.0) * 3
  }

  // 3. Complaint rate penalty (acceptable baseline is <= 0.1%)
  if (complaintRate > 0.1) {
    const excess = complaintRate - 0.1
    score -= Math.min(25, excess * 100)
  }

  return Math.max(0, Math.min(100, Math.round(score * 10) / 10))
}

/**
 * Derives categorical status label from score and listing state.
 */
export function getReputationStatus(score: number, ipListed: boolean): 'Good' | 'Needs Attention' | 'Listed' {
  if (ipListed) return 'Listed'
  if (score < 75) return 'Needs Attention'
  return 'Good'
}

/**
 * Fallback sending IPs for development / testing when DB rows aren't populated yet.
 */
export const FALLBACK_SENDING_IPS: SendingIpRecord[] = [
  {
    id: 'ip-primary-1',
    ip_address: '168.119.142.10',
    label: 'Primary Hetzner Mail Node (EU)',
  },
  {
    id: 'ip-secondary-2',
    ip_address: '136.243.88.25',
    label: 'Dedicated Relay Node (Hetzner)',
  },
]

/**
 * Performs a DNSBL reputation check on a specific sending IP, logs the check to
 * ip_reputation_checks, and returns the result.
 */
export async function checkIpReputation(ipId: string): Promise<IpReputationCheckResult> {
  let ipRecord: SendingIpRecord | null = null

  if (supabase) {
    try {
      const { data } = await supabase
        .from('sending_ips')
        .select('*')
        .eq('id', ipId)
        .single()
      if (data) ipRecord = data as SendingIpRecord
    } catch {
      // Fallback
    }
  }

  if (!ipRecord) {
    ipRecord = FALLBACK_SENDING_IPS.find((i) => i.id === ipId) || {
      id: ipId,
      ip_address: '168.119.142.10',
      label: 'Primary Node',
    }
  }

  const rblResult = await checkBlacklists(ipRecord.ip_address)
  const checkedAt = new Date().toISOString()

  if (supabase) {
    try {
      await supabase.from('ip_reputation_checks').insert({
        ip_id: ipRecord.id,
        checked_at: checkedAt,
        listed: rblResult.listed,
        listings: rblResult.listings,
      })
    } catch (err) {
      console.warn('[reputation] Non-blocking: failed to save ip_reputation_check:', err)
    }
  }

  return {
    ipId: ipRecord.id,
    ipAddress: ipRecord.ip_address,
    label: ipRecord.label,
    listed: rblResult.listed,
    listings: rblResult.listings,
    checkedAt,
  }
}

/**
 * Fetches the most recent reputation check for an IP from cache/db,
 * or performs a check if none exists.
 */
export async function getLatestIpReputation(ipId: string): Promise<IpReputationCheckResult> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('ip_reputation_checks')
        .select('*, sending_ips(ip_address, label)')
        .eq('ip_id', ipId)
        .order('checked_at', { ascending: false })
        .limit(1)
        .single()

      if (!error && data) {
        return {
          id: data.id,
          ipId: data.ip_id,
          ipAddress: data.sending_ips?.ip_address || '168.119.142.10',
          label: data.sending_ips?.label,
          listed: data.listed,
          listings: data.listings,
          checkedAt: data.checked_at,
        }
      }
    } catch {
      // ignore
    }
  }

  return checkIpReputation(ipId)
}

/**
 * Computes composite reputation for a specific mailbox.
 */
export async function getMailboxReputation(mailboxId: string): Promise<MailboxReputationResult> {
  let email = mailboxId
  let sendingIpId = 'ip-primary-1'
  let totalSent = 0
  let bounces = 0
  let complaints = 0

  if (supabase) {
    try {
      const { data: mb } = await supabase
        .from('mailboxes')
        .select('id, email, provider, sent_today, sending_ip_id')
        .eq('id', mailboxId)
        .single()

      if (mb) {
        email = mb.email
        if (mb.sending_ip_id) sendingIpId = mb.sending_ip_id
      }

      // Query send history / counts from campaigns or blast_queue
      const { data: bq } = await supabase
        .from('blast_queue')
        .select('status')
        .eq('assigned_mailbox', email)

      if (bq && bq.length > 0) {
        totalSent = bq.filter((r) => r.status === 'sent' || r.status === 'failed').length
        bounces = bq.filter((r) => r.status === 'failed').length
      }
    } catch {
      // ignore
    }
  }

  const bounceRate = totalSent > 0 ? (bounces / totalSent) * 100 : 0
  const complaintRate = totalSent > 0 ? (complaints / totalSent) * 100 : 0

  const ipCheck = await getLatestIpReputation(sendingIpId)
  const score = calculateCompositeReputationScore({
    bounceRate,
    complaintRate,
    ipListed: ipCheck.listed,
    totalSent,
  })

  return {
    mailboxId,
    email,
    totalSent,
    bounces,
    complaints,
    bounceRate: Math.round(bounceRate * 100) / 100,
    complaintRate: Math.round(complaintRate * 1000) / 1000,
    ipListed: ipCheck.listed,
    ipListings: ipCheck.listings,
    score,
    status: getReputationStatus(score, ipCheck.listed),
    lastCheckedAt: ipCheck.checkedAt,
  }
}

/**
 * Returns full detailed reputation for all sending IPs and fleet mailboxes (Admin view).
 */
export async function getAdminReputationOverview(): Promise<{
  ips: IpReputationCheckResult[]
  mailboxes: MailboxReputationResult[]
  aggregateScore: number
}> {
  let ips: SendingIpRecord[] = []

  if (supabase) {
    try {
      const { data } = await supabase.from('sending_ips').select('*')
      if (data && data.length > 0) ips = data as SendingIpRecord[]
    } catch {
      // Fallback
    }
  }

  if (ips.length === 0) {
    ips = FALLBACK_SENDING_IPS
  }

  const ipResults = await Promise.all(ips.map((i) => getLatestIpReputation(i.id)))

  // Get active mailboxes
  let mailboxIds: string[] = ['dispatch@gateways.global', 'payments@gateways.global']
  if (supabase) {
    try {
      const { data: mbs } = await supabase.from('mailboxes').select('id, email')
      if (mbs && mbs.length > 0) {
        mailboxIds = mbs.map((m) => m.id)
      }
    } catch {
      // ignore
    }
  }

  const mailboxResults = await Promise.all(mailboxIds.map((id) => getMailboxReputation(id)))

  const scores = mailboxResults.map((m) => m.score)
  const aggregateScore =
    scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 95

  return {
    ips: ipResults,
    mailboxes: mailboxResults,
    aggregateScore,
  }
}

/**
 * Returns redacted reputation summary for the visitor surface (Visitor view).
 * Scoped to only the mailbox(es) sending the active campaign, with literal IPs redacted.
 */
export async function getVisitorReputationSummary(campaignId?: string): Promise<VisitorReputationSummary> {
  const adminOverview = await getAdminReputationOverview()

  let relevantMailboxes = adminOverview.mailboxes
  if (campaignId && supabase) {
    try {
      const { data: camp } = await supabase
        .from('campaigns')
        .select('throttling')
        .eq('id', campaignId)
        .single()

      const selected = camp?.throttling?.selectedMailboxes
      if (Array.isArray(selected) && selected.length > 0) {
        const filtered = adminOverview.mailboxes.filter((m) => selected.includes(m.email))
        if (filtered.length > 0) {
          relevantMailboxes = filtered
        }
      }
    } catch {
      // ignore
    }
  }

  const ipListed = adminOverview.ips.some((i) => i.listed)
  const totalBounces = relevantMailboxes.reduce((acc, m) => acc + m.bounces, 0)
  const totalSent = relevantMailboxes.reduce((acc, m) => acc + m.totalSent, 0)
  const bounceRatePercent = totalSent > 0 ? Math.round((totalBounces / totalSent) * 1000) / 10 : 0.8

  const scores = relevantMailboxes.map((m) => m.score)
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 92

  return {
    status: getReputationStatus(avgScore, ipListed),
    bounceRatePercent,
    ipListed,
    hasActiveBlacklist: ipListed,
    score: avgScore,
    mailboxesCount: relevantMailboxes.length,
  }
}
