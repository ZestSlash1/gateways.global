import 'server-only'
import { supabase } from '../supabase'

export type PostmasterReputation = 'HIGH' | 'MEDIUM' | 'LOW' | 'BAD' | 'UNKNOWN'

export interface PostmasterDomainRecord {
  domain: string
  reputation: PostmasterReputation
  userReportedSpamRate: number | null
  spamRate?: number | null
  spfSuccessRate: number | null
  dkimSuccessRate: number | null
  dmarcSuccessRate: number | null
  verificationTxt?: string | null
  updatedAt: string
}

export type PostmasterData = PostmasterDomainRecord

export interface PostmasterDomainInput {
  domain: string
  reputation: PostmasterReputation
  userReportedSpamRate?: number | null
  spfSuccessRate?: number | null
  dkimSuccessRate?: number | null
  dmarcSuccessRate?: number | null
  verificationTxt?: string | null
}

export interface PostmasterReadinessEvaluation {
  status: 'green' | 'yellow' | 'red'
  headline: string
  reason?: string
  reputation: PostmasterReputation
  spamRate: number | null
  details: Record<string, any>
}

// Only offline fixtures use memory. Missing telemetry carries no alignment claims.
const inMemoryPostmasterStore = new Map<string, PostmasterDomainRecord>()

export async function getDomainPostmasterData(domain: string): Promise<PostmasterDomainRecord | null> {
  const norm = (domain || '').toLowerCase().trim()
  if (!norm) return null

  if (!supabase) return inMemoryPostmasterStore.get(norm) ?? null
  const { data, error } = await supabase
    .from('domain_postmaster_metrics')
    .select('*')
    .eq('domain', norm)
    .order('recorded_at', { ascending: false, nullsFirst: false })
    .order('id')
    .limit(1)
    .maybeSingle()
  if (error) throw new Error('Could not load Postmaster metrics: ' + error.message)
  if (!data) return null
  return {
    domain: data.domain,
    reputation: (data.reputation as PostmasterReputation) || 'UNKNOWN',
    userReportedSpamRate: data.spam_rate ?? null,
    spamRate: data.spam_rate ?? null,
    spfSuccessRate: data.spf_rate ?? null,
    dkimSuccessRate: data.dkim_rate ?? null,
    dmarcSuccessRate: data.dmarc_rate ?? null,
    verificationTxt: data.verification_txt ?? null,
    updatedAt: data.recorded_at || data.created_at,
  }
}

export async function recordPostmasterMetrics(
  input: PostmasterDomainInput
): Promise<PostmasterDomainRecord> {
  const norm = input.domain.toLowerCase().trim()
  const spam = input.userReportedSpamRate ?? null
  const record: PostmasterDomainRecord = {
    domain: norm,
    reputation: input.reputation,
    userReportedSpamRate: spam,
    spamRate: spam,
    spfSuccessRate: input.spfSuccessRate ?? null,
    dkimSuccessRate: input.dkimSuccessRate ?? null,
    dmarcSuccessRate: input.dmarcSuccessRate ?? null,
    verificationTxt: input.verificationTxt ?? null,
    updatedAt: new Date().toISOString(),
  }

  if (supabase) {
    const { error } = await supabase.from('domain_postmaster_metrics').insert({
      domain: norm,
      reputation: record.reputation,
      spam_rate: record.userReportedSpamRate,
      spf_rate: record.spfSuccessRate,
      dkim_rate: record.dkimSuccessRate,
      dmarc_rate: record.dmarcSuccessRate,
      verification_txt: record.verificationTxt,
      recorded_at: record.updatedAt,
    })
    if (error) throw new Error('Could not save Postmaster metrics: ' + error.message)
  } else {
    inMemoryPostmasterStore.set(norm, record)
  }
  return record
}

/**
 * Evaluates Google Postmaster Tools readiness for a domain.
 * Bad reputation or spam complaint rate > 0.3% is a hard red block.
 * Low reputation or spam complaint rate > 0.1% is a yellow warning.
 */
export async function evaluatePostmasterReadiness(
  domain: string,
  simulatedReputation?: PostmasterReputation,
  simulatedSpamRate?: number | null
): Promise<PostmasterReadinessEvaluation> {
  const norm = (domain || '').toLowerCase().trim()
  const record = await getDomainPostmasterData(norm)
  const reputation = simulatedReputation ?? record?.reputation ?? 'UNKNOWN'

  // If simulation is provided without explicit spam rate, clean reputations have 0 spam rate
  let spamRate = record?.userReportedSpamRate ?? null
  if (simulatedSpamRate !== undefined) {
    spamRate = simulatedSpamRate
  } else if (simulatedReputation === 'HIGH' || simulatedReputation === 'MEDIUM') {
    spamRate = 0
  }

  const details = {
    domain: norm,
    reputation,
    spamRatePercent: spamRate !== null ? Math.round(spamRate * 1000) / 10 : null,
    spfSuccessRate: record?.spfSuccessRate ?? null,
    dkimSuccessRate: record?.dkimSuccessRate ?? null,
    dmarcSuccessRate: record?.dmarcSuccessRate ?? null,
    lastUpdated: record?.updatedAt ?? null,
  }

  if (reputation === 'BAD') {
    return {
      status: 'red',
      headline: 'Google Postmaster: Bad reputation',
      reason: `Gmail classifies ${norm} with Bad reputation. High volume of cold rejections or spam flags. Sends to Gmail will fail or route to spam.`,
      reputation,
      spamRate,
      details,
    }
  }

  if (spamRate !== null && spamRate >= 0.003) {
    return {
      status: 'red',
      headline: `Google Postmaster: Spam rate ${(spamRate * 100).toFixed(2)}% exceeds 0.3% limit`,
      reason: `User-reported spam rate is ${(spamRate * 100).toFixed(2)}%, exceeding Google's strict 0.30% enforcement ceiling. Immediate delivery degradation active.`,
      reputation,
      spamRate,
      details,
    }
  }

  if (reputation === 'LOW') {
    return {
      status: 'yellow',
      headline: 'Google Postmaster: Low reputation',
      reason: `Gmail reports elevated negative signals for ${norm}. A significant portion of mail may be diverted to spam.`,
      reputation,
      spamRate,
      details,
    }
  }

  if (spamRate !== null && spamRate >= 0.001) {
    return {
      status: 'yellow',
      headline: `Google Postmaster: Spam rate ${(spamRate * 100).toFixed(2)}% (caution)`,
      reason: `Spam rate is ${(spamRate * 100).toFixed(2)}%, exceeding Google's 0.10% recommended baseline. Reduce pacing.`,
      reputation,
      spamRate,
      details,
    }
  }

  if (reputation === 'HIGH') {
    return {
      status: 'green',
      headline: 'Google Postmaster: High reputation',
      reputation,
      spamRate,
      details,
    }
  }

  if (reputation === 'MEDIUM') {
    return {
      status: 'green',
      headline: 'Google Postmaster: Medium reputation',
      reputation,
      spamRate,
      details,
    }
  }

  // UNKNOWN or new domain
  return {
    status: 'yellow',
    headline: 'Google Postmaster: Insufficient data or pending verification',
    reason: `No recent Google Postmaster metrics available for ${norm}. New domains require 24-48h of authenticated traffic to populate reputation metrics.`,
    reputation: 'UNKNOWN',
    spamRate: null,
    details,
  }
}

/**
 * Whether Google Postmaster telemetry should BLOCK a launch, or null to allow.
 *
 * Blocks only on evidence of a real problem, never on missing data. Google
 * retired Domain/IP reputation in Postmaster Tools v2 (2025-2026) and holds
 * back spam-rate figures below a daily Gmail-volume threshold, so a new or
 * low-volume domain legitimately has no reputation and a blank spam rate --
 * demanding a fresh positive reading (as this gate used to) made every such
 * domain permanently unlaunchable. The real guardrails remain:
 *   - BAD reputation or a spam rate at/above Google's 0.3% ceiling -> status
 *     'red' (set by evaluatePostmasterReadiness) -> block.
 *   - LOW reputation, while Google still reports it, -> block.
 *   - A *measured* DMARC alignment at or below 95% -> block.
 * Unknown reputation, a stale reading, or a blank spam rate are surfaced as
 * warnings elsewhere but do not block; the per-recipient verification, bounce
 * guard, and seed-inbox placement tests are the live safety net.
 */
export function postmasterLaunchIssue(pm: PostmasterReadinessEvaluation): string | null {
  if (pm.status === 'red' || pm.reputation === 'LOW') return pm.reason || pm.headline
  const dmarc = pm.details?.dmarcSuccessRate
  if (typeof dmarc === 'number' && dmarc <= 0.95) return 'Measured DMARC alignment is at or below 95%. Fix SPF/DKIM alignment before sending.'
  return null
}
