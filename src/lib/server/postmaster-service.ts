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

// In-memory fallback for local dev, offline tests, or unseeded DB
const inMemoryPostmasterStore = new Map<string, PostmasterDomainRecord>([
  [
    'gateways.global',
    {
      domain: 'gateways.global',
      reputation: 'UNKNOWN',
      userReportedSpamRate: null,
      spamRate: null,
      spfSuccessRate: 1.0,
      dkimSuccessRate: 1.0,
      dmarcSuccessRate: 1.0,
      verificationTxt: 'google-site-verification=gateways-global-postmaster-verify',
      updatedAt: '2026-09-24T00:00:00.000Z',
    },
  ],
  [
    'getgatewaysglobal.com',
    {
      domain: 'getgatewaysglobal.com',
      reputation: 'UNKNOWN', // New domain provisioned 2026-09-23
      userReportedSpamRate: null,
      spamRate: null,
      spfSuccessRate: 1.0,
      dkimSuccessRate: 1.0,
      dmarcSuccessRate: 1.0,
      verificationTxt: 'google-site-verification=getgatewaysglobal-com-postmaster-verify',
      updatedAt: '2026-09-24T00:00:00.000Z',
    },
  ],
  [
    'getgatewaysglobal.net',
    {
      domain: 'getgatewaysglobal.net',
      reputation: 'UNKNOWN', // New domain provisioned 2026-09-23
      userReportedSpamRate: null,
      spamRate: null,
      spfSuccessRate: 1.0,
      dkimSuccessRate: 1.0,
      dmarcSuccessRate: 1.0,
      verificationTxt: 'google-site-verification=getgatewaysglobal-net-postmaster-verify',
      updatedAt: '2026-09-24T00:00:00.000Z',
    },
  ],
])

export async function getDomainPostmasterData(domain: string): Promise<PostmasterDomainRecord | null> {
  const norm = (domain || '').toLowerCase().trim()
  if (!norm) return null

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('domain_postmaster_metrics')
        .select('*')
        .eq('domain', norm)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) {
        // e.g. PGRST205 relation "domain_postmaster_metrics" does not exist
        console.warn(`[postmaster-service] DB read fallback for ${norm}:`, error.message || error)
      } else if (data) {
        return {
          domain: data.domain,
          reputation: (data.reputation as PostmasterReputation) || 'UNKNOWN',
          userReportedSpamRate: data.spam_rate ?? null,
          spamRate: data.spam_rate ?? null,
          spfSuccessRate: data.spf_rate ?? null,
          dkimSuccessRate: data.dkim_rate ?? null,
          dmarcSuccessRate: data.dmarc_rate ?? null,
          verificationTxt: data.verification_txt ?? null,
          updatedAt: data.recorded_at || data.created_at || new Date().toISOString(),
        }
      }
    } catch (err) {
      // Fall through to memory store on DB network/table issue
      console.warn(`[postmaster-service] DB exception fallback for ${norm}:`, err)
    }
  }

  return inMemoryPostmasterStore.get(norm) || null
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

  inMemoryPostmasterStore.set(norm, record)

  if (supabase) {
    try {
      await supabase.from('domain_postmaster_metrics').insert({
        domain: norm,
        reputation: record.reputation,
        spam_rate: record.userReportedSpamRate,
        spf_rate: record.spfSuccessRate,
        dkim_rate: record.dkimSuccessRate,
        dmarc_rate: record.dmarcSuccessRate,
        verification_txt: record.verificationTxt,
        recorded_at: record.updatedAt,
      })
    } catch {
      // Non-fatal if table not migrated yet
    }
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
      headline: 'Google Postmaster: Bad reputation (0% inboxing)',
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
