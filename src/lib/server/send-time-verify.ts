import 'server-only'
import { checkEmailWithReacher } from './reacher-client'

/**
 * Mailbox check made by the blast worker just before each send. Reacher
 * manages under 2 addresses a second, so checking a whole 20k upload in the
 * campaign wizard took hours; checking only what is about to go out keeps up
 * with the warmup caps (a few hundred a day) and keeps the SMTP probing from
 * the sending IP small.
 *
 * Only a conclusive answer stops a send: a timeout or an 'unknown' result
 * sends as before, with bounce-guard as the backstop.
 */

// Longer than the wizard's old 6s: sends are paced 20-45s apart anyway, and
// most slow checks are Yahoo-hosted addresses that do finish.
export const SEND_TIME_VERIFY_TIMEOUT_MS = 15_000

// Every mailbox in a campaign drains at once; this keeps Reacher (and its
// headless browser for Yahoo) from being asked for more than a few checks at
// a time, which is what made most wizard checks time out.
const MAX_CONCURRENT_CHECKS = 4

export interface SendTimeVerdict {
  /** Why the address is skipped. */
  reason: string
  /** Mailbox doesn't exist / domain can't receive: suppress so no campaign retries it. */
  suppress: boolean
}

let active = 0
const waiting: Array<() => void> = []

async function withCheckSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT_CHECKS) {
    // Woken with a slot handed over by a finishing check (still counted in `active`).
    await new Promise<void>((resolve) => waiting.push(resolve))
  } else {
    active++
  }
  try {
    return await fn()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else active--
  }
}

/** Why `email` must not be sent to, or null to send it. */
export async function sendTimeVerdict(
  email: string,
  reacherUrl = process.env.REACHER_API_URL
): Promise<SendTimeVerdict | null> {
  if (!reacherUrl) return null
  const result = await withCheckSlot(() => checkEmailWithReacher(email, reacherUrl, SEND_TIME_VERIFY_TIMEOUT_MS))
  if (result.reachability === 'invalid') return { reason: result.bounceReason, suppress: true }
  if (result.isDisposable) return { reason: 'Disposable email provider', suppress: false }
  return null
}
