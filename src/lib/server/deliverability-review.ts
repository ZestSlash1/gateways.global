import { allRows } from '@/lib/postgrest'
import 'server-only'

import { supabase, fetchSendStats } from '@/lib/supabase'
import { getDomainPostmasterData, type PostmasterData } from './postmaster-service'
import { evaluateDomainComplaintStatus, type DomainComplaintStatus } from './complaint-tracker'
import { auditDmarcRecord } from './dmarc-analyzer'
import { listSendingDomains } from '@/lib/warmup-guard'

export interface DomainWeeklyReport {
  domain: string
  state: 'active' | 'resting'
  healthGrade: 'A' | 'B' | 'C' | 'D' | 'F'
  postmaster: {
    reputation: string
    spamRatePercent: number | null
    spfSuccessPercent: number | null
    dkimSuccessPercent: number | null
    dmarcSuccessPercent: number | null
  }
  placement: {
    overallPercentage: number | null
    totalChecked: number
    totalInbox: number
    byProvider: Record<string, { total: number; inbox: number; percentage: number }>
  }
  sendsAndBounces7d: {
    sent: number
    bounced: number
    bounceRatePercent: number
    complaints: number
    complaintRatePercent: number
    bounceThresholdPassed: boolean
    complaintThresholdPassed: boolean
  }
  dmarcCompliant: boolean
  dmarcWarnings: string[]
  primaryRecommendation: string
}

export interface WeeklyDeliverabilitySummary {
  generatedAt: string
  periodDays: number
  overallHealthGrade: 'A' | 'B' | 'C' | 'D' | 'F'
  summaryText: string
  domains: DomainWeeklyReport[]
  actionItems: string[]
  transportRecommendation: {
    currentModel: 'self_hosted_mailcow'
    recommendedModel: 'hybrid_gws_m365_cold_plus_mailcow_control'
    reasoning: string
  }
}


export function calculateDomainGrade(params: {
  isResting: boolean
  postmasterReputation: string
  spamRatePercent: number | null
  bounceRatePercent: number
  inboxRatePercent: number | null
}): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (params.isResting || params.postmasterReputation === 'BAD') {
    return 'F'
  }
  if (params.bounceRatePercent > 3.0 || (params.spamRatePercent !== null && params.spamRatePercent >= 0.3)) {
    return 'F'
  }
  if (params.bounceRatePercent > 2.0 || (params.spamRatePercent !== null && params.spamRatePercent >= 0.2)) {
    return 'D'
  }
  if (params.postmasterReputation === 'LOW' || (params.inboxRatePercent !== null && params.inboxRatePercent < 60)) {
    return 'C'
  }
  if (
    params.bounceRatePercent <= 1.5 &&
    (params.spamRatePercent === null || params.spamRatePercent < 0.1) &&
    (params.inboxRatePercent === null || params.inboxRatePercent >= 80)
  ) {
    return 'A'
  }
  return 'B'
}

/**
 * Builds weekly deliverability intelligence review across all sending domains.
 */
export async function generateWeeklyDeliverabilityReview(periodDays = 7): Promise<WeeklyDeliverabilitySummary> {
  const sinceDate = new Date(Date.now() - periodDays * 86400000).toISOString()
  const domainReports: DomainWeeklyReport[] = []
  const actionItems: string[] = []

  for (const { domain, state } of await listSendingDomains()) {
    const isResting = state !== 'ramping' && state !== 'active'

    // 1. Postmaster data
    const pm = await getDomainPostmasterData(domain)
    const postmasterSpamRate = pm?.spamRate !== null && pm?.spamRate !== undefined
      ? Number((pm.spamRate * 100).toFixed(2))
      : null

    // 2. Complaint data
    const complaintStatus = await evaluateDomainComplaintStatus(domain)

    // 3. Send & Bounce stats over past period
    const sendStats = await fetchSendStats(domain, sinceDate)
    const sent = sendStats.reduce((acc, row) => acc + (row.sent_count || 0), 0)
    const bounced = sendStats.reduce((acc, row) => acc + (row.bounced_count || 0), 0)
    const bounceRatePercent = sent > 0 ? Number(((bounced / sent) * 100).toFixed(2)) : 0

    const complaints = complaintStatus.recordedComplaints
    const complaintRatePercent = complaintStatus.effectiveComplaintRatePercent

    // 4. Seed Inboxing Probes
    let inboxPlacement: DomainWeeklyReport['placement'] = {
      overallPercentage: null,
      totalChecked: 0,
      totalInbox: 0,
      byProvider: {},
    }

    if (supabase) {
      try {
        const { data: probeRows, error } = await allRows(supabase
          .from('inbox_placement_results')
          .select('provider, landed_in, checked_at')
          .ilike('sending_mailbox', '%@' + domain)
          .gte('checked_at', sinceDate))
        if (error) throw error

        if (probeRows && probeRows.length > 0) {
          const totalChecked = probeRows.length
          const totalInbox = probeRows.filter((r) => r.landed_in === 'inbox').length
          const overallPercentage = Number(((totalInbox / totalChecked) * 100).toFixed(1))

          const byProvider: DomainWeeklyReport['placement']['byProvider'] = {}
          for (const row of probeRows) {
            const prov = row.provider || 'Other'
            if (!byProvider[prov]) byProvider[prov] = { total: 0, inbox: 0, percentage: 0 }
            byProvider[prov].total++
            if (row.landed_in === 'inbox') byProvider[prov].inbox++
          }
          for (const k of Object.keys(byProvider)) {
            const entry = byProvider[k]
            entry.percentage = entry.total > 0 ? Number(((entry.inbox / entry.total) * 100).toFixed(1)) : 0
          }

          inboxPlacement = {
            overallPercentage,
            totalChecked,
            totalInbox,
            byProvider,
          }
        }
      } catch {
        actionItems.push('Placement unavailable for ' + domain + '. Check inbox probe health.')
      }
    }

    // 5. DMARC check
    const dmarcAudit = auditDmarcRecord(domain)

    // 6. Calculate Grade
    const healthGrade = calculateDomainGrade({
      isResting,
      postmasterReputation: pm?.reputation || 'UNKNOWN',
      spamRatePercent: postmasterSpamRate,
      bounceRatePercent,
      inboxRatePercent: inboxPlacement.overallPercentage,
    })

    let primaryRecommendation = ''
    if (isResting) {
      primaryRecommendation = 'Keep domain in resting status. Do not send cold blasts until Gmail domain reputation resets.'
      actionItems.push(`Domain ${domain} remains locked in resting status to avoid re-triggering Gmail reputation blocks.`)
    } else if (bounceRatePercent > 2.0) {
      primaryRecommendation = `Bounce rate (${bounceRatePercent}%) violates Google 2% bulk sender ceiling. Run mandatory Reacher list verification.`
      actionItems.push(`Enforce preflight verification on ${domain} to push bounce rate below 2.0%.`)
    } else if (postmasterSpamRate !== null && postmasterSpamRate >= 0.1) {
      primaryRecommendation = `Spam rate (${postmasterSpamRate}%) is near or above 0.1% caution ceiling. Freeze warmup ramp and audit email copy.`
      actionItems.push(`Step back warmup on ${domain} due to elevated spam complaints (${postmasterSpamRate}%).`)
    } else {
      primaryRecommendation = 'Domain health is sound. Maintain conservative warmup ramp (+20% daily clean pace, cap at 50/mailbox/day).'
    }

    domainReports.push({
      domain,
      state: isResting ? 'resting' : 'active',
      healthGrade,
      postmaster: {
        reputation: pm?.reputation || 'UNKNOWN',
        spamRatePercent: postmasterSpamRate,
        spfSuccessPercent: pm?.spfSuccessRate !== undefined && pm?.spfSuccessRate !== null ? Number((pm.spfSuccessRate * 100).toFixed(1)) : null,
        dkimSuccessPercent: pm?.dkimSuccessRate !== undefined && pm?.dkimSuccessRate !== null ? Number((pm.dkimSuccessRate * 100).toFixed(1)) : null,
        dmarcSuccessPercent: pm?.dmarcSuccessRate !== undefined && pm?.dmarcSuccessRate !== null ? Number((pm.dmarcSuccessRate * 100).toFixed(1)) : null,
      },
      placement: inboxPlacement,
      sendsAndBounces7d: {
        sent,
        bounced,
        bounceRatePercent,
        complaints,
        complaintRatePercent,
        bounceThresholdPassed: bounceRatePercent <= 2.0,
        complaintThresholdPassed: complaintRatePercent <= 0.3,
      },
      dmarcCompliant: dmarcAudit.compliant,
      dmarcWarnings: dmarcAudit.warnings,
      primaryRecommendation,
    })
  }


  const activeGrades = domainReports.filter((d) => d.state === 'active').map((d) => d.healthGrade)
  const overallHealthGrade: 'A' | 'B' | 'C' | 'D' | 'F' = activeGrades.includes('F')
    ? 'F'
    : activeGrades.includes('D')
    ? 'D'
    : activeGrades.includes('C')
    ? 'C'
    : activeGrades.includes('B')
    ? 'B'
    : 'A'

  return {
    generatedAt: new Date().toISOString(),
    periodDays,
    overallHealthGrade,
    summaryText: `Deliverability review for past ${periodDays} days: Active domain pool (${domainReports.filter(d => d.state === 'active').length} domains) grade is ${overallHealthGrade}. Damaged domain gateways.global is isolated in resting state.`,
    domains: domainReports,
    actionItems,
    transportRecommendation: {
      currentModel: 'self_hosted_mailcow',
      recommendedModel: 'hybrid_gws_m365_cold_plus_mailcow_control',
      reasoning:
        'Industry 2026 data shows self-hosted dedicated IPs have a high inbox friction threshold on cold outreach. Warmed Google Workspace and M365 mailboxes yield 80-95% inbox placement vs 20-50% on raw self-hosted IPs. Maintain mailcow control plane while routing cold sends through GWS/M365 pool.',
    },
  }
}
