import { fetchSuppressionList, insertSuppressionItem, type SuppressionItem } from './supabase'

export interface SuppressedRecipient {
  email: string
  reason: string
}

export interface FilterSuppressedResult {
  sendable: string[]
  suppressed: SuppressedRecipient[]
}

/**
 * Filters a list of email addresses against the domain's suppression list.
 * Excludes any emails that appear on suppression_list for that domain (case-insensitive).
 * Suppressed recipients are excluded and never count against ramp caps.
 */
export async function filterSuppressed(
  domain: string,
  emails: string[]
): Promise<FilterSuppressedResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  if (!emails || emails.length === 0) {
    return { sendable: [], suppressed: [] }
  }

  const suppressionRows = await fetchSuppressionList(normalizedDomain)
  const suppressionMap = new Map<string, string>()

  for (const item of suppressionRows) {
    if (item.email) {
      suppressionMap.set(item.email.toLowerCase().trim(), item.reason || 'manual')
    }
  }

  const sendable: string[] = []
  const suppressed: SuppressedRecipient[] = []

  for (const email of emails) {
    const rawEmail = (email || '').trim()
    if (!rawEmail) continue

    const lower = rawEmail.toLowerCase()
    const suppressedReason = suppressionMap.get(lower)

    if (suppressedReason) {
      suppressed.push({
        email: rawEmail,
        reason: suppressedReason,
      })
    } else {
      sendable.push(rawEmail)
    }
  }

  return { sendable, suppressed }
}

/**
 * Adds an email to the suppression list for the domain.
 * Normalizes email case and prevents duplicate insertion.
 */
export async function addSuppression(
  domain: string,
  email: string,
  reason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual',
  campaignId?: string
): Promise<void> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  const normalizedEmail = (email || '').toLowerCase().trim()

  if (!normalizedEmail) {
    return
  }

  await insertSuppressionItem({
    domain: normalizedDomain,
    email: normalizedEmail,
    reason,
    campaign_id: campaignId ?? null,
  })
}

/**
 * Helper to process bounce, complaint, or unsubscribe events from webhooks / sync routines.
 * Automatically adds the email to the domain suppression list.
 */
export async function handleBounceOrComplaint(
  domain: string,
  email: string,
  type: 'bounce' | 'hard_bounce' | 'complaint' | 'spam' | 'unsubscribe',
  campaignId?: string
): Promise<{ suppressed: boolean; reason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual' }> {
  let mappedReason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual'

  switch (type) {
    case 'bounce':
    case 'hard_bounce':
      mappedReason = 'hard_bounce'
      break
    case 'complaint':
    case 'spam':
      mappedReason = 'complaint'
      break
    case 'unsubscribe':
      mappedReason = 'unsubscribe'
      break
    default:
      mappedReason = 'manual'
      break
  }

  await addSuppression(domain, email, mappedReason, campaignId)
  return { suppressed: true, reason: mappedReason }
}
