/**
 * @deprecated Listmonk's blocklist is the single source of truth (@/lib/listmonk).
 * This compatibility bridge delegates to `@/lib/listmonk` and maintains memory fallback
 * to satisfy remaining legacy imports in files outside Agent E's ownership
 * (src/app/campaigns/new/page.tsx, src/components/campaigns/wizard/Step2AudienceSetup.tsx,
 * src/components/campaigns/steps/LeadsStep.tsx, src/app/campaigns/new/new-campaign.test.ts)
 * so that `npm run build` and tests pass per coordination rules.
 */

import { isBlocklisted, getListmonkConfig } from './listmonk'
import { fetchSuppressedEmails } from './supabase'

export interface SuppressedRecipient {
  email: string
  reason: string
}

export interface FilterSuppressedResult {
  sendable: string[]
  suppressed: SuppressedRecipient[]
}

const memorySuppression = new Map<string, string>()

// How many isBlocklisted lookups run concurrently. Checking one email at a
// time (a full network round trip each) makes large lead lists (thousands of
// rows) take minutes; a bounded batch of parallel lookups keeps this fast
// without hammering Listmonk with thousands of simultaneous requests.
const SUPPRESSION_CHECK_CONCURRENCY = 20

/**
 * Filters emails using Listmonk's blocklist and in-memory registry.
 */
export async function filterSuppressed(
  domain: string,
  emails: string[]
): Promise<FilterSuppressedResult> {
  if (!emails || emails.length === 0) {
    return { sendable: [], suppressed: [] }
  }

  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  const sendable: string[] = []
  const suppressed: SuppressedRecipient[] = []

  // Anything already known locally is resolved without a network call, and
  // only the remainder needs an isBlocklisted lookup.
  const toCheck: string[] = []
  for (const rawEmail of emails) {
    const clean = (rawEmail || '').trim()
    if (!clean) continue

    const localReason = memorySuppression.get(`${normalizedDomain}:${clean.toLowerCase()}`)
    if (localReason) {
      suppressed.push({ email: clean, reason: localReason })
    } else {
      toCheck.push(clean)
    }
  }

  // Supabase suppression_list is the source of truth (unsubscribes and
  // bounces are always written there). Throws on error: failing closed is
  // the point -- Listmonk lookups used to fail *open*, returning "not
  // blocklisted" for every address while Listmonk was rejecting the app.
  const recorded = await fetchSuppressedEmails(toCheck)
  const remaining: string[] = []
  for (const clean of toCheck) {
    const reason = recorded.get(clean.toLowerCase())
    if (reason) suppressed.push({ email: clean, reason })
    else remaining.push(clean)
  }

  // Listmonk is an optional mirror; only consult it when it's configured.
  const listmonkConfigured = Boolean(getListmonkConfig().authHeader)
  for (let i = 0; listmonkConfigured && i < remaining.length; i += SUPPRESSION_CHECK_CONCURRENCY) {
    const batch = remaining.slice(i, i + SUPPRESSION_CHECK_CONCURRENCY)
    const results = await Promise.all(
      batch.map(async (clean) => ({ clean, blocked: await isBlocklisted(clean) }))
    )
    for (const { clean, blocked } of results) {
      if (blocked) {
        suppressed.push({ email: clean, reason: 'blocklisted' })
      } else {
        sendable.push(clean)
      }
    }
  }

  if (!listmonkConfigured) sendable.push(...remaining)

  return { sendable, suppressed }
}

/**
 * Compatibility bridge for legacy addSuppression.
 */
export async function addSuppression(
  domain: string,
  email: string,
  reason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual',
  _campaignId?: string
): Promise<void> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  const clean = (email || '').toLowerCase().trim()
  if (clean) {
    memorySuppression.set(`${normalizedDomain}:${clean}`, reason)
  }
}

/**
 * Compatibility bridge for legacy handleBounceOrComplaint.
 */
export async function handleBounceOrComplaint(
  domain: string,
  email: string,
  type: 'bounce' | 'hard_bounce' | 'complaint' | 'spam' | 'unsubscribe',
  campaignId?: string
): Promise<{ suppressed: boolean; reason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual' }> {
  let mappedReason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual' = 'manual'
  if (type === 'bounce' || type === 'hard_bounce') mappedReason = 'hard_bounce'
  else if (type === 'complaint' || type === 'spam') mappedReason = 'complaint'
  else if (type === 'unsubscribe') mappedReason = 'unsubscribe'

  await addSuppression(domain, email, mappedReason, campaignId)
  return { suppressed: true, reason: mappedReason }
}
