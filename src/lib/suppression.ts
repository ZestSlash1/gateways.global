/**
 * @deprecated Listmonk's blocklist is the single source of truth (@/lib/listmonk).
 * This compatibility bridge delegates to `@/lib/listmonk` and maintains memory fallback
 * to satisfy remaining legacy imports in files outside Agent E's ownership
 * (src/app/campaigns/new/page.tsx, src/components/campaigns/wizard/Step2AudienceSetup.tsx,
 * src/components/campaigns/steps/LeadsStep.tsx, src/app/campaigns/new/new-campaign.test.ts)
 * so that `npm run build` and tests pass per coordination rules.
 */

import { isBlocklisted } from './listmonk'

export interface SuppressedRecipient {
  email: string
  reason: string
}

export interface FilterSuppressedResult {
  sendable: string[]
  suppressed: SuppressedRecipient[]
}

const memorySuppression = new Map<string, string>()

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

  for (const email of emails) {
    const clean = (email || '').trim()
    if (!clean) continue

    const localReason = memorySuppression.get(`${normalizedDomain}:${clean.toLowerCase()}`)
    if (localReason) {
      suppressed.push({ email: clean, reason: localReason })
      continue
    }

    const blocked = await isBlocklisted(clean)
    if (blocked) {
      suppressed.push({
        email: clean,
        reason: 'blocklisted',
      })
    } else {
      sendable.push(clean)
    }
  }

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
