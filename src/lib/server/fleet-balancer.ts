/**
 * ESP Smart Balancer
 * Categorizes recipient email domains by ESP provider (Google, Microsoft, Yahoo, Corporate)
 * and interleaves leads in round-robin fashion to distribute sending load and protect inboxing reputation.
 */

export type EspProvider = 'google' | 'microsoft' | 'yahoo' | 'corporate'

const GOOGLE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'google.com',
])

const MICROSOFT_DOMAINS = new Set([
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'microsoft.com',
  'office365.com',
])

const YAHOO_DOMAINS = new Set([
  'yahoo.com',
  'ymail.com',
  'aol.com',
  'myyahoo.com',
  'rocketmail.com',
])

/**
 * Extracts and categorizes the ESP provider from an email address or domain string.
 */
export function categorizeDomain(emailOrDomain: string): EspProvider {
  if (!emailOrDomain || typeof emailOrDomain !== 'string') {
    return 'corporate'
  }

  const trimmed = emailOrDomain.trim().toLowerCase()
  const domain = trimmed.includes('@') ? trimmed.split('@').pop() || '' : trimmed

  if (!domain || !domain.includes('.')) {
    return 'corporate'
  }

  if (GOOGLE_DOMAINS.has(domain)) {
    return 'google'
  }

  if (MICROSOFT_DOMAINS.has(domain)) {
    return 'microsoft'
  }

  if (YAHOO_DOMAINS.has(domain)) {
    return 'yahoo'
  }

  return 'corporate'
}

export interface BalancedLead<T = unknown> {
  lead: T
  email: string
  espProvider: EspProvider
  queueOrder: number
}

/**
 * Partitions leads into provider buckets and interleaves them round-robin.
 * Halts when targetQuota is reached or lead list is exhausted.
 */
export function interleaveLeads<T extends { id: string; email: string }>(
  leads: T[],
  targetQuota?: number
): BalancedLead<T>[] {
  if (!leads || leads.length === 0) {
    return []
  }

  const buckets: Record<EspProvider, T[]> = {
    google: [],
    microsoft: [],
    yahoo: [],
    corporate: [],
  }

  for (const lead of leads) {
    const provider = categorizeDomain(lead.email)
    buckets[provider].push(lead)
  }

  const providers: EspProvider[] = ['google', 'microsoft', 'yahoo', 'corporate']
  const result: BalancedLead<T>[] = []
  const maxQuota = targetQuota && targetQuota > 0 ? targetQuota : leads.length

  let addedInPass = true
  while (result.length < maxQuota && addedInPass) {
    addedInPass = false
    for (const provider of providers) {
      if (result.length >= maxQuota) break
      const queue = buckets[provider]
      if (queue.length > 0) {
        const item = queue.shift()!
        result.push({
          lead: item,
          email: item.email,
          espProvider: provider,
          queueOrder: result.length,
        })
        addedInPass = true
      }
    }
  }

  return result
}
