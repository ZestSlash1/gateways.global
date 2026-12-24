import { allRows } from '@/lib/postgrest'
/**
 * Send Readiness Evaluation Engine
 *
 * Deliverability has independent layers, and fixing the wrong one wastes
 * days, so checks are grouped by layer to point straight at what's failing:
 *
 * - domain:    SPF/DKIM/DMARC published, domain + sending IP not blacklisted
 * - infra:     sending IP has matching forward-confirmed reverse DNS (PTR)
 * - sending:   today's warmup cap, recent bounce rate, suppression list sync
 * - placement: where seed-inbox probes actually landed (inbox vs spam)
 *
 * Computes status: 'green' | 'yellow' | 'red'. Runs server-side only (DNS
 * lookups); the dashboard reads it through /api/readiness.
 */

import { checkBlacklists, resolveSendingIps, type BlacklistListing } from './blacklist-check'
import { getTodaysCap, getSendingMailboxUsage } from './ramp-guard'
import { fetchSuppressionList, fetchSendStats, fetchMailboxes, fetchCampaigns, supabase } from './supabase'

import type { ReadinessLayer } from './readiness-layers'

export { READINESS_LAYERS, type ReadinessLayer } from './readiness-layers'

export type ReadinessColor = 'green' | 'yellow' | 'red'

export interface ReadinessCheckItem {
  id: 'dns' | 'blacklist' | 'ptr' | 'send_cap' | 'bounce_rate' | 'suppression_sync' | 'placement' | 'postmaster'
  layer: ReadinessLayer
  title: string
  status: ReadinessColor
  headline: string
  reason?: string
  details?: Record<string, any>
}

export interface SendReadinessResult {
  status: ReadinessColor
  headline: string
  summary: string
  items: ReadinessCheckItem[]
  evaluatedAt: string
  metrics: {
    cap: number
    alreadySentToday: number
    remainingCap: number
    usagePercent: number
    suppressionCount: number
    lastSuppressionSyncMinutesAgo: number | null
    blacklistsListed: number
    dnsValid: boolean
    bounceRatePercent: number | null
  }
}

export interface ReadinessEvaluationOverrides {
  simulatedDnsValid?: boolean
  simulatedBlacklistListed?: boolean
  simulatedBlacklistDetails?: string
  simulatedRemainingCap?: number
  simulatedDailyCap?: number
  simulatedSentToday?: number
  simulatedSuppressionSyncAgeHours?: number
  simulatedPtrValid?: boolean
  /** Recent bounce rate in percent; `null` simulates "no sends yet". */
  simulatedBounceRatePercent?: number | null
  /** Seed-inbox placement percent; `null` simulates "no seed inboxes configured". */
  simulatedPlacementPercent?: number | null
  /** Google Postmaster Tools reputation override */
  simulatedPostmasterReputation?: 'HIGH' | 'MEDIUM' | 'LOW' | 'BAD' | 'UNKNOWN'
}

// Green under 1.5%; red above the 2% at which /api/cron/bounce-guard
// auto-pauses campaigns.
const BOUNCE_WARN_PERCENT = 1.5
const BOUNCE_BLOCK_PERCENT = 2.0
const BOUNCE_WINDOW_DAYS = 14

async function resolveTxtJoined(host: string): Promise<string[]> {
  const dns = await import('node:dns')
  const records = await dns.promises.resolveTxt(host)
  return records.map((chunks) => chunks.join(''))
}

// Selectors mailcow and common providers publish under; mailcow's default is "dkim".
const DKIM_SELECTORS = ['dkim', 'default', 'mailcow', 'k1', 'google', 'selector1']

/**
 * Checks that SPF, DKIM and DMARC are actually published for a domain.
 * (Previously this returned "valid" unconditionally.)
 */
export async function evaluateDnsStatus(
  domain: string,
  overrides?: ReadinessEvaluationOverrides
): Promise<{ valid: boolean; reason?: string; details: Record<string, any> }> {
  if (overrides?.simulatedDnsValid !== undefined) {
    const valid = overrides.simulatedDnsValid
    return {
      valid,
      reason: valid
        ? undefined
        : `DNS verification failed for ${domain}: DKIM or SPF record is missing or misconfigured.`,
      details: {
        spf: valid,
        dkim: valid,
        dmarc: valid,
      },
    }
  }

  const spf = await resolveTxtJoined(domain)
    .then((txt) => txt.some((t) => t.toLowerCase().startsWith('v=spf1')))
    .catch(() => false)
  const dmarc = await resolveTxtJoined(`_dmarc.${domain}`)
    .then((txt) => txt.some((t) => t.toUpperCase().startsWith('V=DMARC1')))
    .catch(() => false)

  let dkimSelector: string | null = null
  for (const selector of DKIM_SELECTORS) {
    const found = await resolveTxtJoined(`${selector}._domainkey.${domain}`)
      .then((txt) => txt.some((t) => /(^|;)\s*p=[A-Za-z0-9+/]/.test(t)))
      .catch(() => false)
    if (found) {
      dkimSelector = selector
      break
    }
  }

  const missing = [!spf && 'SPF', !dkimSelector && 'DKIM', !dmarc && 'DMARC'].filter(Boolean)
  return {
    valid: missing.length === 0,
    reason: missing.length > 0 ? `${missing.join(', ')} not found in DNS for ${domain}.` : undefined,
    details: { spf, dkim: dkimSelector !== null, dmarc, selector: dkimSelector },
  }
}

/**
 * Forward-confirmed reverse DNS for each sending IP: the PTR name must resolve
 * back to the same IP. A missing or generic PTR (e.g. the hosting provider's
 * default) is one of the strongest spam signals for a self-hosted sender.
 */
export type DnsPreflightCheckFn = (domain: string) => Promise<{
  dnsValid: boolean
  dnsReason?: string
  ptrValid: boolean
  ptrReason?: string
}>

let dnsPreflightOverride: DnsPreflightCheckFn | null = null

export function _setDnsPreflightForTesting(fn: DnsPreflightCheckFn | null) {
  dnsPreflightOverride = fn
}

export function getDnsPreflightOverride(): DnsPreflightCheckFn | null {
  return dnsPreflightOverride
}

export async function evaluatePtr(domain: string): Promise<{ valid: boolean; reason?: string; details: Record<string, any> }> {
  const ips = await resolveSendingIps(domain)
  if (ips.length === 0) {
    return { valid: false, reason: `Could not determine the sending IP for ${domain}.`, details: { ips } }
  }
  const dns = await import('node:dns')
  const results = await Promise.all(
    ips.map(async (ip) => {
      const names = await dns.promises.reverse(ip).catch(() => [] as string[])
      for (const name of names) {
        const forward = await dns.promises.resolve4(name).catch(() => [] as string[])
        if (forward.includes(ip)) return { ip, ptr: name, ok: true }
      }
      return { ip, ptr: names[0] || null, ok: false }
    })
  )
  const bad = results.filter((r) => !r.ok)
  return {
    valid: bad.length === 0,
    reason:
      bad.length > 0
        ? bad
            .map((r) => `${r.ip} reverse DNS is ${r.ptr ? `"${r.ptr}", which doesn't resolve back to it` : 'missing'}.`)
            .join(' ')
        : undefined,
    details: { ips: results },
  }
}

/** Bounce rate across campaigns created in the last BOUNCE_WINDOW_DAYS. */
async function getRecentBounceRate(domain: string): Promise<{ percent: number | null; sent: number; bounced: number }> {
  const since = Date.now() - BOUNCE_WINDOW_DAYS * 24 * 3600 * 1000
  const campaigns = (await fetchCampaigns(domain)).filter((c) => {
    const created = new Date(c.createdAt).getTime()
    return Number.isFinite(created) && created >= since
  })
  const sent = campaigns.reduce((sum, c) => sum + (c.sentCount || 0), 0)
  const bounced = campaigns.reduce((sum, c) => sum + (c.bouncedCount || 0), 0)
  return { percent: sent > 0 ? Math.round((bounced / sent) * 1000) / 10 : null, sent, bounced }
}

/** Seed-inbox placement for the most recent campaign that has results. */
async function getLatestPlacement(domain: string): Promise<{
  percent: number | null
  status: 'no_seeds' | 'pending' | 'complete'
  display: string
  campaignName?: string
}> {
  const { getCampaignPlacementMetrics, fetchActiveSeedAccounts } = await import('./server/inbox-placement-scanner')
  const seeds = await fetchActiveSeedAccounts()
  if (seeds.length === 0) return { percent: null, status: 'no_seeds', display: 'No seed inboxes configured' }

  const campaigns = await fetchCampaigns(domain)
  for (const campaign of campaigns.slice(0, 5)) {
    const summary = await getCampaignPlacementMetrics(campaign.id)
    if (summary.status === 'complete') {
      return {
        percent: summary.overallPercentage,
        status: 'complete',
        display: summary.displayString,
        campaignName: campaign.name,
      }
    }
  }
  return { percent: null, status: 'pending', display: 'No placement results yet' }
}

/**
 * Calculates current sent count today for the given domain.
 */
async function getAlreadySentToday(domain: string): Promise<number> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  let alreadySentToday = 0

  // The warmup counters are what the sender enforces the cap against.
  const usage = await getSendingMailboxUsage()
  if (usage) return usage.sentToday

  // Fallback calculation: mailboxes or send_stats or active campaign
  const mailboxes = await fetchMailboxes(normalizedDomain)
  if (mailboxes && mailboxes.length > 0) {
    alreadySentToday = mailboxes.reduce((sum, m) => sum + (m.sent_today || 0), 0)
  } else {
    const todayIso = new Date().toISOString().slice(0, 10)
    const stats = await fetchSendStats(normalizedDomain)
    const todayStat = stats.find((s) => s.created_at && s.created_at.startsWith(todayIso))
    if (todayStat) {
      alreadySentToday = todayStat.sent_count || 0
    } else {
      const campaigns = await fetchCampaigns(normalizedDomain)
      const active = campaigns.find((c) => c.status === 'running')
      if (active && active.domain === normalizedDomain) {
        alreadySentToday = active.sentCount || 0
      } else {
        alreadySentToday = 0
      }
    }
  }

  return alreadySentToday
}

/**
 * Domains that mail actually goes out from: those of mailboxes that aren't
 * paused. Readiness used to check only the workspace domain (gateways.global)
 * even while it was resting and every send came from other domains.
 */
async function getActiveSendingDomains(fallback: string): Promise<string[]> {
  if (!supabase) return [fallback]
  const { data, error } = await allRows(supabase.from('mailboxes').select('email, status'))
  if (error || !data) return [fallback]
  const domains = Array.from(
    new Set(
      data
        .filter((m: { status: string }) => m.status !== 'paused')
        .map((m: { email: string }) => m.email.split('@')[1]?.toLowerCase())
        .filter((d): d is string => Boolean(d))
    )
  ).sort()
  return domains.length > 0 ? domains : [fallback]
}

/**
 * Evaluates the full 4-point send readiness for a domain.
 */
export async function evaluateSendReadiness(
  domain: string,
  overrides?: ReadinessEvaluationOverrides
): Promise<SendReadinessResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()

  // ----------------------------------------------------
  // 1. DNS / DKIM / SPF check
  // ----------------------------------------------------
  const sendingDomains = await getActiveSendingDomains(normalizedDomain)
  const dnsResults = await Promise.all(
    sendingDomains.map(async (d) => ({ domain: d, ...(await evaluateDnsStatus(d, overrides)) }))
  )
  const dnsFailures = dnsResults.filter((r) => !r.valid)
  const dnsResult = {
    valid: dnsFailures.length === 0,
    reason: dnsFailures.length > 0 ? dnsFailures.map((r) => r.reason).join(' ') : undefined,
  }
  const dnsItem: ReadinessCheckItem = {
    id: 'dns',
    layer: 'domain',
    title: 'SPF / DKIM / DMARC',
    status: dnsResult.valid ? 'green' : 'red',
    headline: dnsResult.valid
      ? `Published for ${sendingDomains.join(', ')}`
      : 'Authentication records missing',
    reason: dnsResult.reason,
    details: { domains: dnsResults },
  }

  // ----------------------------------------------------
  // 2. Blacklist check (Spamhaus, MXToolbox, Barracuda, SpamCop)
  // ----------------------------------------------------
  let blacklistListed = false
  let blacklistIncomplete = false
  let blacklistListings: BlacklistListing[] = []

  if (overrides?.simulatedBlacklistListed !== undefined) {
    blacklistListed = overrides.simulatedBlacklistListed
    blacklistListings = [
      {
        list: 'Spamhaus ZEN',
        status: blacklistListed ? 'listed' : 'clean',
        details: overrides.simulatedBlacklistDetails || (blacklistListed ? 'Listed on Spamhaus SBL' : 'Clean'),
      },
    ]
  } else {
    const rblResults = await Promise.all(sendingDomains.map((d) => checkBlacklists(d)))
    blacklistListed = rblResults.some((r) => r.listed)
    blacklistIncomplete = rblResults.some((r) => r.incomplete)
    // Every domain shares the sending IP; keep one row per list + target.
    const seen = new Set<string>()
    blacklistListings = rblResults
      .flatMap((r) => r.listings)
      .filter((l) => {
        const key = `${l.list}|${l.target}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  }

  const listedEntries = blacklistListings.filter((l) => l.status === 'listed')
  const failedEntries = blacklistListings.filter((l) => l.status === 'error')
  const blacklistReason = blacklistListed
    ? `Listed on ${listedEntries.map((e) => `${e.list}${e.target ? ` (${e.target})` : ''}`).join(', ')}. Stop sending and request delisting, or rotate to a clean domain.`
    : blacklistIncomplete
      ? `Couldn't get an answer from ${failedEntries.map((e) => e.list).join(', ')}, so a listing there can't be ruled out.`
      : undefined

  const blacklistItem: ReadinessCheckItem = {
    id: 'blacklist',
    layer: 'domain',
    title: 'Blocklists (domain + sending IP)',
    status: blacklistListed ? 'red' : blacklistIncomplete ? 'yellow' : 'green',
    headline: blacklistListed ? 'Listed on a blocklist' : blacklistIncomplete ? 'Some lookups failed' : 'Not listed anywhere checked',
    reason: blacklistReason,
    details: { listings: blacklistListings },
  }

  // ----------------------------------------------------
  // Google Postmaster Tools Domain Reputation
  // ----------------------------------------------------
  const { evaluatePostmasterReadiness, postmasterLaunchIssue } = await import('./server/postmaster-service')
  const postmasterEval = await evaluatePostmasterReadiness(
    normalizedDomain,
    overrides?.simulatedPostmasterReputation
  )
  const postmasterIssue = supabase && !overrides?.simulatedPostmasterReputation ? postmasterLaunchIssue(postmasterEval) : null
  const postmasterItem: ReadinessCheckItem = {
    id: 'postmaster',
    layer: 'domain',
    title: 'Google Postmaster Reputation',
    status: postmasterIssue ? 'red' : postmasterEval.status,
    headline: postmasterEval.headline,
    reason: postmasterIssue || postmasterEval.reason,
    details: postmasterEval.details,
  }

  // ----------------------------------------------------
  // Infrastructure: forward-confirmed reverse DNS
  // ----------------------------------------------------
  const ptrResult =
    overrides?.simulatedPtrValid !== undefined
      ? { valid: overrides.simulatedPtrValid, reason: overrides.simulatedPtrValid ? undefined : 'Simulated PTR mismatch.', details: {} }
      : await evaluatePtr(sendingDomains[0])

  const ptrItem: ReadinessCheckItem = {
    id: 'ptr',
    layer: 'infra',
    title: 'Reverse DNS (PTR)',
    status: ptrResult.valid ? 'green' : 'red',
    headline: ptrResult.valid ? 'Sending IP identity matches' : 'Reverse DNS mismatch',
    reason: ptrResult.reason,
    details: ptrResult.details,
  }

  // ----------------------------------------------------
  // 3. Send cap check
  // ----------------------------------------------------
  let cap = 2500
  let rampDay = 4
  if (overrides?.simulatedDailyCap !== undefined) {
    cap = overrides.simulatedDailyCap
  } else {
    const capRes = await getTodaysCap(normalizedDomain)
    cap = capRes.cap
    rampDay = capRes.rampDay
  }

  let alreadySentToday = 0
  if (overrides?.simulatedSentToday !== undefined) {
    alreadySentToday = overrides.simulatedSentToday
  } else if (overrides?.simulatedRemainingCap !== undefined) {
    alreadySentToday = Math.max(0, cap - overrides.simulatedRemainingCap)
  } else {
    alreadySentToday = await getAlreadySentToday(normalizedDomain)
  }

  const remainingCap = Math.max(0, cap - alreadySentToday)
  const usagePercent = cap > 0 ? Math.min(100, Math.round((alreadySentToday / cap) * 100)) : 100

  let sendCapStatus: ReadinessColor = 'green'
  let sendCapHeadline = `${remainingCap.toLocaleString()} sends remaining today`
  let sendCapReason: string | undefined

  if (remainingCap <= 0) {
    sendCapStatus = 'red'
    sendCapHeadline = "Today's Send Cap Exhausted"
    sendCapReason = `Daily ramp quota of ${cap.toLocaleString()} is fully exhausted (${alreadySentToday.toLocaleString()} sent). Outbound sends are locked until midnight UTC.`
  } else if (usagePercent >= 80) {
    sendCapStatus = 'yellow'
    sendCapHeadline = `Approaching Daily Cap (${usagePercent}% used)`
    sendCapReason = `Only ${remainingCap.toLocaleString()} sends remaining of ${cap.toLocaleString()} today (${usagePercent}% utilized). Consider pacing large blasts.`
  }

  const sendCapItem: ReadinessCheckItem = {
    id: 'send_cap',
    layer: 'sending',
    title: "Today's Send Quota & Ramp Cap",
    status: sendCapStatus,
    headline: sendCapHeadline,
    reason: sendCapReason,
    details: { cap, alreadySentToday, remainingCap, usagePercent, rampDay },
  }

  // ----------------------------------------------------
  // 4. Suppression list
  // ----------------------------------------------------
  // Suppression lives in Supabase and is checked right before every send
  // (fail closed), so what matters is that the list can be read -- not how
  // long ago someone last unsubscribed. The old "sync age" rule turned red
  // after any 24h without a new unsubscribe, and invented "synced 30m ago"
  // for an empty list.
  let suppressionCount = 0
  let suppressionStatus: ReadinessColor = 'green'
  let suppressionHeadline: string
  let suppressionReason: string | undefined
  let ageMinutes: number | null = null
  const suppressionDetails: Record<string, any> = {}

  if (overrides?.simulatedSuppressionSyncAgeHours !== undefined) {
    // Test hook: keep the simulated stale-feed behaviour.
    const ageHours = overrides.simulatedSuppressionSyncAgeHours
    ageMinutes = Math.round(ageHours * 60)
    suppressionHeadline = `Synced ${ageMinutes < 60 ? `${ageMinutes}m ago` : `${Math.round(ageHours)}h ago`}`
    if (ageHours > 24) {
      suppressionStatus = 'red'
      suppressionHeadline = `Suppression Sync Stale (${Math.round(ageHours)}h ago)`
      suppressionReason = `Suppression list was last updated ${Math.round(ageHours)} hours ago (>24h threshold). Bounce and complaint webhooks may be stalled. Unsubscribe protection is degraded.`
    } else if (ageHours >= 18) {
      suppressionStatus = 'yellow'
      suppressionHeadline = `Suppression Sync Delayed (${Math.round(ageHours)}h ago)`
      suppressionReason = `Suppression list last synced ${Math.round(ageHours)} hours ago (approaching 24h threshold). Verify bounce webhook health.`
    }
  } else if (supabase) {
    const [countRes, newestRes] = await Promise.all([
      supabase.from('suppression_list').select('id', { count: 'exact', head: true }),
      supabase.from('suppression_list').select('created_at').order('created_at', { ascending: false }).limit(1),
    ])
    if (countRes.error) {
      suppressionStatus = 'red'
      suppressionHeadline = "Suppression list can't be read"
      suppressionReason = `Sends stop while the suppression list is unreadable (${countRes.error.message}).`
    } else {
      suppressionCount = countRes.count || 0
      const newest = newestRes.data?.[0]?.created_at as string | undefined
      if (newest) {
        ageMinutes = Math.round((Date.now() - new Date(newest).getTime()) / 60000)
        suppressionDetails.newestIso = newest
      }
      suppressionHeadline = `${suppressionCount.toLocaleString()} suppressed, checked before every send`
    }
  } else {
    suppressionCount = (await fetchSuppressionList(normalizedDomain)).length
    suppressionHeadline = `${suppressionCount.toLocaleString()} suppressed`
  }

  const suppressionItem: ReadinessCheckItem = {
    id: 'suppression_sync',
    layer: 'sending',
    title: 'Suppression list',
    status: suppressionStatus,
    headline: suppressionHeadline,
    reason: suppressionReason,
    details: { count: suppressionCount, ...suppressionDetails },
  }

  // ----------------------------------------------------
  // Sending: recent bounce rate
  // ----------------------------------------------------
  const bounce =
    overrides?.simulatedBounceRatePercent !== undefined
      ? { percent: overrides.simulatedBounceRatePercent, sent: 0, bounced: 0 }
      : await getRecentBounceRate(normalizedDomain)

  let bounceStatus: ReadinessColor = 'green'
  let bounceHeadline = bounce.percent === null ? 'No sends yet' : `${bounce.percent}% over ${BOUNCE_WINDOW_DAYS} days`
  let bounceReason: string | undefined
  if (bounce.percent !== null && bounce.percent > BOUNCE_BLOCK_PERCENT) {
    bounceStatus = 'red'
    bounceHeadline = `Bounce rate ${bounce.percent}%`
    bounceReason = `Bounce rate is above ${BOUNCE_BLOCK_PERCENT}% (bounce-guard pauses campaigns here). Verify the lead list before sending more.`
  } else if (bounce.percent !== null && bounce.percent >= BOUNCE_WARN_PERCENT) {
    bounceStatus = 'yellow'
    bounceHeadline = `Bounce rate ${bounce.percent}%`
    bounceReason = `Bounce rate is at or above ${BOUNCE_WARN_PERCENT}%. Clean or verify the list before it reaches ${BOUNCE_BLOCK_PERCENT}%.`
  }

  const bounceItem: ReadinessCheckItem = {
    id: 'bounce_rate',
    layer: 'sending',
    title: 'Bounce rate',
    status: bounceStatus,
    headline: bounceHeadline,
    reason: bounceReason,
    details: { ...bounce, windowDays: BOUNCE_WINDOW_DAYS },
  }

  // ----------------------------------------------------
  // Placement: seed inbox results
  // ----------------------------------------------------
  let placement: Awaited<ReturnType<typeof getLatestPlacement>>
  if (overrides?.simulatedPlacementPercent !== undefined) {
    const pct = overrides.simulatedPlacementPercent
    placement =
      pct === null
        ? { percent: null, status: 'no_seeds', display: 'No seed inboxes configured' }
        : { percent: pct, status: 'complete', display: `${pct}%` }
  } else {
    placement = await getLatestPlacement(normalizedDomain).catch(() => ({
      percent: null,
      status: 'pending' as const,
      display: 'Placement results unavailable',
    }))
  }

  let placementStatus: ReadinessColor = 'yellow'
  let placementReason: string | undefined
  if (placement.status === 'no_seeds') {
    placementReason = 'Add Gmail and Outlook seed inboxes you control so every launch shows whether it lands in inbox or spam.'
  } else if (placement.status === 'pending' || placement.percent === null) {
    placementReason = 'No campaign has placement results yet.'
  } else if (placement.percent >= 80) {
    placementStatus = 'green'
  } else if (placement.percent < 50) {
    placementStatus = 'red'
    placementReason = `Only ${placement.percent}% of seed probes reached the inbox. Test a plain-text version: if that lands, the copy is the problem; if not, it's the domain or IP.`
  } else {
    placementReason = `${placement.percent}% of seed probes reached the inbox. Check which provider is filtering you.`
  }

  const placementItem: ReadinessCheckItem = {
    id: 'placement',
    layer: 'placement',
    title: 'Inbox placement (seed tests)',
    status: placementStatus,
    headline: placement.display,
    reason: placementReason,
    details: placement,
  }

  const items = [dnsItem, blacklistItem, postmasterItem, ptrItem, sendCapItem, bounceItem, suppressionItem, placementItem]

  // Overall status resolution:
  // Red if ANY check is red.
  // Yellow if NO check is red and ANY check is yellow.
  // Green if all checks are green.
  let overallStatus: ReadinessColor = 'green'
  let overallHeadline = 'Ready to Send'
  let overallSummary = 'All infrastructure and compliance pre-flight checks are passing. Outbound dispatching is clear.'

  if (items.some((i) => i.status === 'red')) {
    overallStatus = 'red'
    overallHeadline = 'Dispatch Blocked'
    const redReasons = items.filter((i) => i.status === 'red').map((i) => i.reason || i.headline)
    overallSummary = `Outbound sending blocked: ${redReasons.join(' • ')}`
  } else if (items.some((i) => i.status === 'yellow')) {
    overallStatus = 'yellow'
    overallHeadline = 'Warning / Degraded'
    const yellowReasons = items.filter((i) => i.status === 'yellow').map((i) => i.reason || i.headline)
    overallSummary = `Caution recommended: ${yellowReasons.join(' • ')}`
  }

  return {
    status: overallStatus,
    headline: overallHeadline,
    summary: overallSummary,
    items,
    evaluatedAt: new Date().toISOString(),
    metrics: {
      cap,
      alreadySentToday,
      remainingCap,
      usagePercent,
      suppressionCount,
      lastSuppressionSyncMinutesAgo: ageMinutes,
      blacklistsListed: listedEntries.length,
      dnsValid: dnsResult.valid,
      bounceRatePercent: bounce.percent,
    },
  }
}
