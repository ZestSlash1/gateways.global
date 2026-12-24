/**
 * Flags an email domain as a likely typo of one of a small set of well-known
 * consumer mail providers (e.g. `gmial.com` -> `gmail.com`). Deliberately a
 * fixed reference list, not a general domain-popularity dataset: an
 * edit-distance check against a large dynamic set of domains risks flagging
 * real small-business domains as "typos" of unrelated popular ones. See
 * design.md's "Decisions" for the full rationale.
 */

export const WELL_KNOWN_PROVIDER_DOMAINS: readonly string[] = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'aol.com',
  'live.com',
  'msn.com',
  'protonmail.com',
  'comcast.net',
  'proton.me', 'fastmail.com', 'zoho.com', 'gmx.com', 'googlemail.com', 'ymail.com', 'me.com', 'mac.com', 'mail.com',
]

const TYPO_DISTANCE_THRESHOLD = 2

export interface TypoDomainResult {
  isTypo: boolean
  typoOf?: string
}

/**
 * Damerau-Levenshtein edit distance (insert/delete/substitute/adjacent
 * transpose each cost 1) - transposition is included because the single most
 * common real-world typo shape is two adjacent letters swapped (e.g.
 * "gmial" for "gmail"), which plain Levenshtein counts as distance 2 instead
 * of 1.
 */
export function damerauLevenshteinDistance(a: string, b: string): number {
  const al = a.length
  const bl = b.length
  if (al === 0) return bl
  if (bl === 0) return al

  const d: number[][] = Array.from({ length: al + 1 }, () => new Array(bl + 1).fill(0))
  for (let i = 0; i <= al; i++) d[i][0] = i
  for (let j = 0; j <= bl; j++) d[0][j] = j

  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(
        d[i - 1][j] + 1, // deletion
        d[i][j - 1] + 1, // insertion
        d[i - 1][j - 1] + cost // substitution
      )
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + cost) // adjacent transposition
      }
    }
  }

  return d[al][bl]
}

/**
 * Checks whether `domain` is a likely typo of one of the well-known provider
 * domains. Never flags an exact match (that's not a typo, it's correct), and
 * never flags a domain further than TYPO_DISTANCE_THRESHOLD from every
 * reference - a real, unrelated domain that happens to differ by 3+ edits is
 * left alone.
 */
export function checkTypoDomain(domain: string): TypoDomainResult {
  const normalized = (domain || '').toLowerCase().trim()
  if (!normalized || WELL_KNOWN_PROVIDER_DOMAINS.includes(normalized)) return { isTypo: false }

  let best: { reference: string; distance: number } | null = null

  for (const reference of WELL_KNOWN_PROVIDER_DOMAINS) {
    if (normalized === reference) {
      // An exact match to a well-known domain is correct, not a typo -
      // short-circuit so it can never be flagged against a different entry.
      return { isTypo: false }
    }
    if (reference.length < 8 || Math.abs(normalized.length - reference.length) > TYPO_DISTANCE_THRESHOLD) continue
    const distance = damerauLevenshteinDistance(normalized, reference)
    if (distance <= TYPO_DISTANCE_THRESHOLD && (!best || distance < best.distance)) {
      best = { reference, distance }
    }
  }

  if (!best) return { isTypo: false }
  return { isTypo: true, typoOf: best.reference }
}
