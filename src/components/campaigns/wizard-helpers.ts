import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'

export interface StepValidationResult {
  isValid: boolean
  error?: string
}

export function validateAudienceStep(
  campaignName: string,
  validLeadCount: number
): StepValidationResult {
  if (!campaignName || !String(campaignName).trim()) {
    return { isValid: false, error: 'Please enter a campaign name.' }
  }
  if (!validLeadCount || validLeadCount <= 0) {
    return { isValid: false, error: 'At least one valid lead email is required.' }
  }
  return { isValid: true }
}

export function validateMessageStep(
  subject: string,
  body: string
): StepValidationResult {
  if (!subject || !String(subject).trim()) {
    return { isValid: false, error: 'Subject line is required.' }
  }
  if (!body || !String(body).trim()) {
    return { isValid: false, error: 'Email body is required.' }
  }
  return { isValid: true }
}

export function validateMailboxStep(
  selectedEmails: string[],
  minDelay: number,
  maxDelay: number
): StepValidationResult {
  if (!selectedEmails || selectedEmails.length === 0) {
    return { isValid: false, error: 'Select at least one sender mailbox.' }
  }
  if (minDelay < 1) {
    return { isValid: false, error: 'Minimum delay must be at least 1 second.' }
  }
  if (minDelay > maxDelay) {
    return { isValid: false, error: 'Minimum delay cannot exceed maximum delay.' }
  }
  return { isValid: true }
}

export interface FleetCapacityResult {
  totalCapacity: number
  isExceeded: boolean
  deficit: number
}

export function calculateFleetCapacity(
  mailboxes: Array<{ email: string; dailyLimit: number; healthScore?: number }>,
  selectedEmails: string[],
  totalLeads: number
): FleetCapacityResult {
  const selectedSet = new Set(selectedEmails)
  const totalCapacity = mailboxes
    .filter((m) => selectedSet.has(m.email))
    .reduce((sum, m) => sum + (m.dailyLimit || 0), 0)

  const isExceeded = totalLeads > totalCapacity
  const deficit = isExceeded ? totalLeads - totalCapacity : 0

  return {
    totalCapacity,
    isExceeded,
    deficit,
  }
}

export interface ConfidenceParams {
  mailboxes: Array<{ email: string; healthScore: number; dailyLimit?: number }>
  selectedEmails: string[]
  subject: string
  body: string
  minDelay: number
  maxDelay: number
}

export interface ConfidenceResult {
  score: number
  status: 'Optimal' | 'Good' | 'Moderate' | 'At Risk'
  details: string[]
}

export function calculateDeliverabilityConfidence(
  params: ConfidenceParams
): ConfidenceResult {
  const { mailboxes, selectedEmails, subject, body, minDelay } = params
  const details: string[] = []

  // 1. Mailbox health baseline (up to 50 points)
  const selectedSet = new Set(selectedEmails)
  const selectedMailboxes = mailboxes.filter((m) => selectedSet.has(m.email))
  const avgHealth = selectedMailboxes.length > 0
    ? selectedMailboxes.reduce((acc, m) => acc + (m.healthScore || 95), 0) / selectedMailboxes.length
    : 90
  const healthComponent = (avgHealth / 100) * 50

  // 2. Throttling safety (up to 25 points)
  let throttleComponent = 25
  if (minDelay < 10) {
    throttleComponent = 10
    details.push('Fast delay jitter (<10s) increases spam risk.')
  } else if (minDelay < 15) {
    throttleComponent = 18
  }

  // 3. Spintax & Personalization diversity (up to 15 points)
  let spintaxComponent = 10
  const hasSpintax = /\{[^{}]*\|[^{}]*\}/.test(subject) || /\{[^{}]*\|[^{}]*\}/.test(body)
  const hasVariables = /\{\{[^{}]+\}\}/.test(subject) || /\{\{[^{}]+\}\}/.test(body)
  if (hasSpintax) spintaxComponent += 3
  if (hasVariables) spintaxComponent += 2

  // 4. Opt-out hygiene & word flags (up to 10 points)
  let contentComponent = 10
  const lowerBody = body.toLowerCase()
  if (
    lowerBody.includes('unsubscribe') ||
    lowerBody.includes('opt out') ||
    lowerBody.includes('opt-out') ||
    lowerBody.includes('reply stop')
  ) {
    contentComponent = 10
  } else {
    contentComponent = 7
  }

  const rawScore = healthComponent + throttleComponent + spintaxComponent + contentComponent
  const score = Math.round(Math.min(99.8, Math.max(50, rawScore)) * 10) / 10

  let status: ConfidenceResult['status'] = 'Optimal'
  if (score < 80) {
    status = 'At Risk'
  } else if (score < 90) {
    status = 'Moderate'
  } else if (score < 95) {
    status = 'Good'
  } else {
    status = 'Optimal'
  }

  return {
    score,
    status,
    details,
  }
}

export function simulateMessagePreview(
  subject: string,
  body: string,
  leadSample?: Record<string, string>
): { subject: string; body: string } {
  const fallbackLead: Record<string, string> = {
    firstName: 'Alex',
    lastName: 'Morgan',
    email: 'alex.m@acme.io',
    company: 'Acme Corp',
    title: 'VP of Growth',
  }

  const effectiveLead = leadSample && Object.keys(leadSample).length > 0 ? leadSample : fallbackLead

  const spunSubject = resolveSpintax(subject || '')
  const finalSubject = interpolateVariables(spunSubject, effectiveLead)

  const spunBody = resolveSpintax(body || '')
  const finalBody = interpolateVariables(spunBody, effectiveLead)

  return {
    subject: finalSubject,
    body: finalBody,
  }
}

export interface SendableLeadsResolution {
  sendableEmails: string[]
  undeliverableCount: number
  riskyCount: number
  deliverableCount: number
}

/**
 * Filters contacts from the deliverability audit to ensure campaigns
 * only send to verified mailboxes, protecting sender reputation and preventing bounces.
 */
export function resolveSendableLeads(
  contacts: Array<{ email: string; status: string }>,
  includeRisky = false
): SendableLeadsResolution {
  let deliverableCount = 0
  let riskyCount = 0
  let undeliverableCount = 0
  const sendableEmails: string[] = []

  for (const c of contacts) {
    if (c.status === 'deliverable' || c.status === 'valid') {
      deliverableCount++
      sendableEmails.push(c.email)
    } else if (c.status === 'risky') {
      riskyCount++
      if (includeRisky) {
        sendableEmails.push(c.email)
      }
    } else if (
      c.status === 'undeliverable' ||
      c.status === 'no-mail-server' ||
      c.status === 'invalid-syntax'
    ) {
      undeliverableCount++
    }
  }

  return { sendableEmails, undeliverableCount, riskyCount, deliverableCount }
}

/**
 * The address a parsed CSV row sends to: a known email column, else the
 * first value that looks like an address.
 */
export function leadEmailOf(lead: Record<string, unknown>): string {
  const raw =
    lead.email ||
    lead.Email ||
    lead['Email Address'] ||
    lead['email_address'] ||
    lead['contact_email'] ||
    Object.values(lead).find((v) => typeof v === 'string' && v.includes('@')) ||
    ''
  return String(raw || '').trim().toLowerCase()
}

/** Which uploaded rows a campaign uses: 1-based and inclusive; `to: null` means the last row. */
export interface LeadRange {
  from: number
  to: number | null
}

export const ALL_LEADS: LeadRange = { from: 1, to: null }

/** The range as concrete row numbers within a list of `total` rows. */
export function clampLeadRange(range: LeadRange, total: number): { from: number; to: number } {
  if (total <= 0) return { from: 1, to: 0 }
  const from = Math.min(Math.max(1, Math.floor(range.from) || 1), total)
  const to = range.to === null ? total : Math.min(Math.max(from, Math.floor(range.to) || from), total)
  return { from, to }
}

/**
 * Keeps the sendable addresses that sit in the chosen rows of the upload, so
 * one list can be sent in slices (rows 1-1,000 now, 2,000-11,300 later).
 */
export function selectLeadRange(
  leads: Array<Record<string, unknown>>,
  sendableEmails: string[],
  range: LeadRange
): string[] {
  const inRange = leadRangeEmails(leads, range)
  return sendableEmails.filter((email) => inRange.has(email.trim().toLowerCase()))
}

/** Addresses (lowercased) on the chosen rows. */
export function leadRangeEmails(leads: Array<Record<string, unknown>>, range: LeadRange): Set<string> {
  const { from, to } = clampLeadRange(range, leads.length)
  return new Set(leads.slice(from - 1, to).map(leadEmailOf))
}

