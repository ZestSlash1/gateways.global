import 'server-only'

/**
 * Microsoft Smart Network Data Services (SNDS) & JMRP Integration
 *
 * SNDS provides data on IP reputation, spam trap hits, and complaint rates
 * across Outlook.com / Hotmail. JMRP forwards per-message ARF complaint reports.
 */

export interface SndsDailyReport {
  ip: string
  activityDate: string
  rcptCommands: number
  dataCommands: number
  filterResult: 'GREEN' | 'YELLOW' | 'RED'
  complaintRatePercent: number
  trapHits: number
}

export interface SndsHealthAssessment {
  healthy: boolean
  redIps: string[]
  totalTrapHits: number
  maxComplaintRatePercent: number
  recommendations: string[]
  reports: SndsDailyReport[]
}

/**
 * Parses SNDS automated daily feed text export.
 * Expected columns (tab or comma separated):
 * IP, Activity date, RCPT commands, DATA commands, Filter result, Complaint rate, Trap hits
 */
export function parseSndsData(feedContent: string): SndsDailyReport[] {
  const lines = feedContent.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const reports: SndsDailyReport[] = []

  for (const line of lines) {
    // Skip comment or header lines
    if (line.startsWith('#') || line.toLowerCase().startsWith('ip') || line.toLowerCase().startsWith('activity')) {
      continue
    }

    const parts = line.split(/[,\t]+/).map((p) => p.trim())
    if (parts.length < 5) continue

    const ip = parts[0]
    const activityDate = parts[1] || new Date().toISOString().split('T')[0]
    const rcptCommands = Number(parts[2]) || 0
    const dataCommands = Number(parts[3]) || 0
    const rawFilter = (parts[4] || '').toUpperCase()
    const filterResult: 'GREEN' | 'YELLOW' | 'RED' =
      rawFilter === 'RED' ? 'RED' : rawFilter === 'YELLOW' ? 'YELLOW' : 'GREEN'

    // Complaint rate can be e.g. "0.1%" or "0.001" or "< 0.1%"
    const rawComplaint = (parts[5] || '0').replace(/[%<>\s]/g, '')
    const complaintRatePercent = Number(rawComplaint) || 0
    const trapHits = Number(parts[6] || 0) || 0

    reports.push({
      ip,
      activityDate,
      rcptCommands,
      dataCommands,
      filterResult,
      complaintRatePercent,
      trapHits,
    })
  }

  return reports
}

/**
 * Assesses Microsoft SNDS health against deliverability thresholds.
 */
export function evaluateSndsHealth(reports: SndsDailyReport[]): SndsHealthAssessment {
  const redIps: string[] = []
  let totalTrapHits = 0
  let maxComplaintRatePercent = 0
  const recommendations: string[] = []

  for (const r of reports) {
    if (r.filterResult === 'RED') {
      redIps.push(r.ip)
    }
    totalTrapHits += r.trapHits
    if (r.complaintRatePercent > maxComplaintRatePercent) {
      maxComplaintRatePercent = r.complaintRatePercent
    }
  }

  if (redIps.length > 0) {
    recommendations.push(
      `Microsoft SNDS reports RED filter status on IP(s): ${redIps.join(', ')}. Sending through Outlook/Hotmail is blocked. Pause or step back immediately.`
    )
  }

  if (totalTrapHits > 0) {
    recommendations.push(
      `Microsoft SNDS detected ${totalTrapHits} spam trap hit(s). Indicates scraped, stale, or unverified contact data. Enforce strict preflight list verification.`
    )
  }

  if (maxComplaintRatePercent >= 0.3) {
    recommendations.push(
      `Microsoft complaint rate reached ${maxComplaintRatePercent}%. Exceeds Microsoft & Google 0.3% threshold. Trip circuit breaker.`
    )
  }

  const healthy = redIps.length === 0 && totalTrapHits === 0 && maxComplaintRatePercent < 0.3

  return {
    healthy,
    redIps,
    totalTrapHits,
    maxComplaintRatePercent,
    recommendations,
    reports,
  }
}
