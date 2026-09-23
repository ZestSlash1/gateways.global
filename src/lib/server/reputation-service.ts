import 'server-only'

import { supabase, insertAuditLog } from '@/lib/supabase'
import {
  checkBlacklists,
  resolveSendingIps,
  type BlacklistListing,
  type BlacklistCheckResult,
} from '@/lib/blacklist-check'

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
  /** Paused (resting) mailboxes don't send; their old score isn't current. */
  paused?: boolean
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

/** Domain whose sending IPs are tracked when sending_ips hasn't been populated. */
const REPUTATION_DOMAIN = process.env.REPUTATION_DOMAIN?.trim() || 'gateways.global'

/**
 * The real sending IPs. When the sending_ips table is empty, discovers them
 * from DNS (SENDING_IPS, else the domain's MX hosts) and registers them, so
 * reputation checks and their history attach to real rows.
 *
 * This replaces a hardcoded fallback of two made-up Hetzner IPs, which meant
 * every reputation check on an empty table was checking addresses this
 * system has never sent from.
 */
export async function listSendingIps(): Promise<SendingIpRecord[]> {
  if (supabase) {
    const { data, error } = await supabase.from('sending_ips').select('*')
    if (!error && data && data.length > 0) return data as SendingIpRecord[]
  }

  const discovered = await resolveSendingIps(REPUTATION_DOMAIN)
  if (discovered.length === 0) return []

  if (supabase) {
    const { data, error } = await supabase
      .from('sending_ips')
      .upsert(
        discovered.map((ip) => ({ ip_address: ip, label: `Discovered from ${REPUTATION_DOMAIN} MX` })),
        { onConflict: 'ip_address' }
      )
      .select()
    if (!error && data && data.length > 0) return data as SendingIpRecord[]
    if (error) console.warn('[reputation] Could not register discovered sending IPs:', error)
  }

  // No database: return unsaved records keyed by the IP itself.
  return discovered.map((ip) => ({ id: ip, ip_address: ip, label: `Discovered from ${REPUTATION_DOMAIN} MX` }))
}

/**
 * Performs a DNSBL reputation check on a specific sending IP, logs the check to
 * ip_reputation_checks, and returns the result.
 */
export async function checkIpReputation(ipId: string): Promise<IpReputationCheckResult> {
  const ipRecord = (await listSendingIps()).find((i) => i.id === ipId)
  if (!ipRecord) {
    throw new Error(`Unknown sending IP id: ${ipId}`)
  }

  const rblResult = await checkBlacklists(ipRecord.ip_address, { bypassCache: true })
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
          ipAddress: data.sending_ips?.ip_address ?? '',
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
  let sendingIpId: string | null = null
  let paused = false
  let totalSent = 0
  let bounces = 0
  let complaints = 0

  if (supabase) {
    try {
      const { data: mb } = await supabase
        .from('mailboxes')
        .select('id, email, provider, sent_today, sending_ip_id, status')
        .eq('id', mailboxId)
        .single()

      if (mb) {
        email = mb.email
        paused = mb.status === 'paused'
        if (mb.sending_ip_id) sendingIpId = mb.sending_ip_id
      }

      // Exact counts, not a row fetch: PostgREST caps selects at 1,000 rows,
      // which silently undercounted any mailbox with a real send history.
      // Bounces are 'bounced' (DSN found by bounce-scanner) or 'failed'
      // (rejected at SMTP time); this previously counted only 'failed', which
      // nothing writes for async bounces, so every mailbox showed 0%.
      const countByStatus = async (statuses: string[]) => {
        const { count } = await supabase!
          .from('blast_queue')
          .select('id', { count: 'exact', head: true })
          .eq('assigned_mailbox', email)
          .in('status', statuses)
        return count ?? 0
      }
      const [delivered, bounced] = await Promise.all([countByStatus(['sent']), countByStatus(['bounced', 'failed'])])
      totalSent = delivered + bounced
      bounces = bounced
    } catch {
      // ignore
    }
  }

  const bounceRate = totalSent > 0 ? (bounces / totalSent) * 100 : 0
  const complaintRate = totalSent > 0 ? (complaints / totalSent) * 100 : 0

  // Single-box setup: a mailbox without an explicit sending_ip_id sends from
  // the (first) discovered sending IP.
  const ipId = sendingIpId ?? (await listSendingIps())[0]?.id
  const ipCheck: Pick<IpReputationCheckResult, 'listed' | 'listings' | 'checkedAt'> = ipId
    ? await getLatestIpReputation(ipId)
    : { listed: false, listings: [], checkedAt: new Date().toISOString() }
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
    paused,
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
  const ips = await listSendingIps()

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

export interface ReputationScanResult {
  domain: string
  checkedAt: string
  listed: boolean
  incomplete: boolean
  ips: IpReputationCheckResult[]
  domainListings: BlacklistListing[]
}

/**
 * Fresh blocklist sweep for the scheduled job: re-checks every sending IP
 * (bypassing the cache and the last stored result) plus the domain itself
 * against the domain blocklists, and writes an audit_log entry whenever
 * anything is listed or a lookup couldn't be completed -- so a listing shows
 * up in the audit trail the day it happens instead of whenever someone next
 * opens the dashboard.
 */
export async function runReputationScan(domain = REPUTATION_DOMAIN): Promise<ReputationScanResult> {
  const sendingIps = await listSendingIps()
  const ips = await Promise.all(sendingIps.map((i) => checkIpReputation(i.id)))

  // Domain lists only (IP lists were just covered above, per IP).
  const domainCheck = await checkBlacklists(domain, { bypassCache: true })
  const ipAddresses = new Set(sendingIps.map((i) => i.ip_address))
  const domainListings = domainCheck.listings.filter((l) => !l.target || !ipAddresses.has(l.target))

  const all = [...ips.flatMap((i) => i.listings), ...domainListings]
  const result: ReputationScanResult = {
    domain,
    checkedAt: new Date().toISOString(),
    listed: all.some((l) => l.status === 'listed'),
    incomplete: sendingIps.length === 0 || all.some((l) => l.status === 'error'),
    ips,
    domainListings,
  }

  if (result.listed || result.incomplete) {
    await insertAuditLog({
      actor: 'system',
      action: result.listed ? 'reputation_blocklisted' : 'reputation_scan_incomplete',
      campaign_id: null,
      detail: {
        domain,
        listed: all.filter((l) => l.status === 'listed'),
        failed: all.filter((l) => l.status === 'error'),
        sendingIps: sendingIps.map((i) => i.ip_address),
      },
    })
  }

  return result
}
