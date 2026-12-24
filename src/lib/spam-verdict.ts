/**
 * Pre-send spam verdict (shared by the server scorer and the UI).
 *
 * `content` is what the copy adds on top of a plain one-line email from the
 * same mailbox; `total` is the whole score. mailcow's own filter adds a spam
 * header at 8 and greylists at 7, so a total of 8+ would be tagged as spam
 * even by our server.
 */
export const SPAM_THRESHOLDS = {
  contentWarn: 2,
  contentBlock: 4,
  totalBlock: 8,
} as const

export interface SpamSymbol {
  name: string
  score: number
  description: string
  /** Also present, with the same score, on the plain baseline email (domain/IP, not the copy). */
  fromBaseline?: boolean
}

export interface SpamScoreResult {
  total: number
  baseline: number
  content: number
  verdict: 'ok' | 'warn' | 'block'
  reason: string
  symbols: SpamSymbol[]
}

export function spamVerdict(input: { total: number; baseline: number; symbols: SpamSymbol[] }): SpamScoreResult {
  const content = Math.round((input.total - input.baseline) * 100) / 100
  const t = SPAM_THRESHOLDS
  let verdict: SpamScoreResult['verdict'] = 'ok'
  let reason = `Content adds ${content} to the domain's baseline of ${input.baseline}.`
  if (input.total >= t.totalBlock) {
    verdict = 'block'
    reason = `Total score ${input.total} is at or above ${t.totalBlock}, where our own mail server would tag it as spam.`
  } else if (content >= t.contentBlock) {
    verdict = 'block'
    reason = `The copy adds ${content} points (limit ${t.contentBlock}). Fix the flagged items below and re-check.`
  } else if (content >= t.contentWarn) {
    verdict = 'warn'
    reason = `The copy adds ${content} points. Launch is allowed, but consider fixing the flagged items.`
  }
  return { ...input, content, verdict, reason }
}
