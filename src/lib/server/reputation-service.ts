import { allRows } from '@/lib/postgrest'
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
  /** At least one blocklist lookup failed, so "not listed" isn't a full all-clear. */
  incomplete: boolean
  listings: BlacklistListing[]
  checkedAt: string
}

export type ReputationStatus = 'Good' | 'Needs Attention' | 'Listed' | 'No sends'

export interface MailboxReputationResult {
  mailboxId: string
  email: string
  provider?: string
  /** Sends over yesterday + today (UTC), from mailbox_warmup. */
  totalSent: number
  bounces: number
  bounceRate: number // e.g. 1.5%
  ipListed: boolean
  ipListings: BlacklistListing[]
  /** 0-100, or null when the mailbox sent nothing in the window (nothing to score). */
  score: number | null
  status: ReputationStatus
  /** Paused (resting) mailboxes don't send; their old score isn't current. */
  paused?: boolean
  lastCheckedAt?: string
}

export interface VisitorReputationSummary {
  status: ReputationStatus
  /** null when the campaign's mailboxes sent nothing yesterday or today. */
  bounceRatePercent: number | null
  ipListed: boolean
  /** Some blocklist lookups failed. */
  ipCheckIncomplete: boolean
  hasActiveBlacklist: boolean
  score: number | null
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
}): number | null {
  const { bounceRate, complaintRate, ipListed, totalSent = 0 } = inputs

  // Nothing sent: nothing to score. (This used to return a perfect 100, so
  // brand-new and deleted-history mailboxes showed as "Good 100".)
  if (totalSent === 0 && !ipListed) {
    return null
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
export function getReputationStatus(score: number | null, ipListed: boolean): ReputationStatus {
  if (ipListed) return 'Listed'
  if (score === null) return 'No sends'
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
    const { data, error } = await allRows(supabase.from('sending_ips').select('*'))
    if (error) throw error
    if (data.length > 0) return data as SendingIpRecord[]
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
    const { error } = await supabase.from('ip_reputation_checks').insert({
      ip_id: ipRecord.id,
      checked_at: checkedAt,
      listed: rblResult.listed,
      listings: rblResult.listings,
    })
    if (error) console.warn('[reputation] Non-blocking: failed to save ip_reputation_check:', error)
  }

  return {
    ipId: ipRecord.id,
    ipAddress: ipRecord.ip_address,
    label: ipRecord.label,
    listed: rblResult.listed,
    incomplete: rblResult.incomplete,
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
          incomplete: Array.isArray(data.listings) && data.listings.some((l: BlacklistListing) => l.status === 'error'),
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
 * Sends and bounces over yesterday + today (UTC) from mailbox_warmup, the
 * per-mailbox counters the sender enforces. The previous version counted
 * blast_queue rows, which are deleted with their campaign: every mailbox
 * then showed "no sends" and a perfect score.
 */
function recentCounts(
  row: { sent_today?: number; bounces_today?: number; sent_yesterday?: number; bounces_yesterday?: number; last_sent_date?: string | null } | undefined,
  now: Date = new Date()
): { sent: number; bounces: number } {
  if (!row) return { sent: 0, bounces: 0 }
  const today = now.toISOString().slice(0, 10)
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000).toISOString().slice(0, 10)
  if (row.last_sent_date === today) {
    return {
      sent: (row.sent_today || 0) + (row.sent_yesterday || 0),
      bounces: (row.bounces_today || 0) + (row.bounces_yesterday || 0),
    }
  }
  // Not rolled over yet today: *_today is yesterday's.
  if (row.last_sent_date === yesterday) return { sent: row.sent_today || 0, bounces: row.bounces_today || 0 }
  return { sent: 0, bounces: 0 }
}
export { recentCounts as _recentCountsForTesting }

async function mailboxReputation(
  mb: { id: string; email: string; status?: string; sending_ip_id?: string | null },
  warmup: Parameters<typeof recentCounts>[0],
  ipChecks: IpReputationCheckResult[]
): Promise<MailboxReputationResult> {
  const { sent, bounces } = recentCounts(warmup)
  const bounceRate = sent > 0 ? (Math.min(bounces, sent) / sent) * 100 : 0
  // Single-box setup: a mailbox without an explicit sending_ip_id sends from
  // the (first) discovered sending IP.
  const ipCheck = (mb.sending_ip_id && ipChecks.find((i) => i.ipId === mb.sending_ip_id)) || ipChecks[0]
  const ipListed = ipCheck?.listed ?? false
  // Complaints are not tracked (no feedback loop), so they don't enter the score.
  const score = calculateCompositeReputationScore({ bounceRate, complaintRate: 0, ipListed, totalSent: sent })
  return {
    mailboxId: mb.id,
    email: mb.email,
    totalSent: sent,
    bounces,
    bounceRate: Math.round(bounceRate * 100) / 100,
    ipListed,
    ipListings: ipCheck?.listings ?? [],
    score,
    status: getReputationStatus(score, ipListed),
    paused: mb.status === 'paused',
    lastCheckedAt: ipCheck?.checkedAt,
  }
}

/**
 * Sending IPs' latest blocklist results plus every mailbox's recent delivery
 * (Admin view). Throws when the mailbox data can't be read, rather than
 * scoring a made-up mailbox list.
 */
export async function getAdminReputationOverview(): Promise<{
  ips: IpReputationCheckResult[]
  mailboxes: MailboxReputationResult[]
  /** Mean score of sending (non-paused) mailboxes that sent recently; null when none did. */
  aggregateScore: number | null
}> {
  if (!supabase) throw new Error('Supabase is not configured')
  const ips = await listSendingIps()
  const ipResults = await Promise.all(ips.map((i) => getLatestIpReputation(i.id)))

  const [{ data: mbs, error: mbError }, { data: warmupRows, error: warmupError }] = await Promise.all([
    allRows(supabase.from('mailboxes').select('id, email, status, sending_ip_id')),
    allRows(supabase.from('mailbox_warmup').select('mailbox, sent_today, bounces_today, sent_yesterday, bounces_yesterday, last_sent_date'), 'mailbox'),
  ])
  if (mbError) throw new Error(`mailboxes read failed: ${mbError.message}`)
  if (warmupError) throw new Error(`mailbox_warmup read failed: ${warmupError.message}`)

  const warmupBy = new Map((warmupRows || []).map((w) => [String(w.mailbox).toLowerCase(), w]))
  const mailboxResults = await Promise.all(
    (mbs || []).map((mb) => mailboxReputation(mb, warmupBy.get(String(mb.email).toLowerCase()), ipResults))
  )

  const scores = mailboxResults.filter((m) => !m.paused && m.score !== null).map((m) => m.score as number)
  const aggregateScore =
    scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null

  return { ips: ipResults, mailboxes: mailboxResults, aggregateScore }
}

/**
 * Redacted reputation summary for the visitor surface, scoped to the
 * mailboxes sending the campaign (literal IPs redacted). Values are null when
 * there's nothing to measure -- this used to fill in 0.8% bounces and a
 * score of 92.
 */
export async function getVisitorReputationSummary(campaignId?: string): Promise<VisitorReputationSummary> {
  const adminOverview = await getAdminReputationOverview()

  // Default scope: mailboxes that are sending (paused ones aren't in any pool).
  let relevantMailboxes = adminOverview.mailboxes.filter((m) => !m.paused)
  if (campaignId && supabase) {
    const { data: camp, error } = await supabase.from('campaigns').select('throttling').eq('id', campaignId).maybeSingle()
    if (error) throw new Error(`campaigns read failed: ${error.message}`)
    const selected = camp?.throttling?.selectedMailboxes
    if (Array.isArray(selected) && selected.length > 0) {
      const wanted = new Set(selected.map((e: string) => String(e).toLowerCase()))
      const filtered = adminOverview.mailboxes.filter((m) => wanted.has(m.email.toLowerCase()))
      if (filtered.length > 0) relevantMailboxes = filtered
    }
  }

  const ipListed = adminOverview.ips.some((i) => i.listed)
  const ipCheckIncomplete = adminOverview.ips.length === 0 || adminOverview.ips.some((i) => i.incomplete)
  const totalBounces = relevantMailboxes.reduce((acc, m) => acc + m.bounces, 0)
  const totalSent = relevantMailboxes.reduce((acc, m) => acc + m.totalSent, 0)
  const bounceRatePercent = totalSent > 0 ? Math.round((Math.min(totalBounces, totalSent) / totalSent) * 1000) / 10 : null

  const scores = relevantMailboxes.filter((m) => m.score !== null).map((m) => m.score as number)
  const score = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null

  return {
    status: getReputationStatus(score, ipListed),
    bounceRatePercent,
    ipListed,
    ipCheckIncomplete,
    hasActiveBlacklist: ipListed,
    score,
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
export async function runReputationScan(domains?: string[]): Promise<ReputationScanResult> {
  const sendingIps = await listSendingIps()
  const ips = await Promise.all(sendingIps.map((i) => checkIpReputation(i.id)))

  // Every domain mail goes out from (it used to check only gateways.global,
  // which is resting, and never the getgatewaysglobal.* sending domains).
  let scanDomains = domains
  if (!scanDomains) {
    const { data, error } = supabase ? await allRows(supabase.from('mailboxes').select('email')) : { data: null, error: null }
    if (error) throw error
    const fromMailboxes = (data || []).map((m) => String(m.email).split('@')[1]).filter(Boolean)
    scanDomains = Array.from(new Set([...fromMailboxes, REPUTATION_DOMAIN])).sort()
  }
  const domain = scanDomains.join(', ')

  // Domain lists only (IP lists were just covered above, per IP).
  const domainChecks = await Promise.all(scanDomains.map((d) => checkBlacklists(d, { bypassCache: true })))
  const ipAddresses = new Set(sendingIps.map((i) => i.ip_address))
  const domainListings = domainChecks
    .flatMap((c) => c.listings)
    .filter((l) => !l.target || !ipAddresses.has(l.target))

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
