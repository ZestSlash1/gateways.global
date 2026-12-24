import 'server-only'
import { isFreshCheck, isSendableVerdict, normalizeEmail, type MailboxCheck } from '@/lib/mailbox-verdict'
import { getMailboxVerifier, type MailboxVerifierProvider } from '@/lib/server/mailbox-verifier'
import { supabaseVerificationStore, type VerificationStore } from '@/lib/server/mailbox-verification-store'

/**
 * Mailbox check made by the blast worker just before each send.
 *
 * Only a confirmed mailbox is sent to. The verdict comes from the cache
 * (filled by the Validator's bulk runs) when it is fresh, otherwise from a
 * single provider check, which is then cached too.
 *
 * Until 2026-12 an inconclusive answer, a verifier outage, or no verifier at
 * all meant "send": after the server move there was no verifier, so every
 * address went out unchecked. Now:
 *   - undeliverable           -> skip and suppress (would hard-bounce)
 *   - risky / unknown         -> skip this address, don't suppress
 *   - no verifier / outage    -> stop this drain; rows stay pending for the
 *                                next tick (fail closed, like suppression)
 *
 * The free checker can't check Yahoo/AOL-hosted mail or ISPs that refuse
 * its IP. Unverified recipients cannot pass the send gate.
 */

// Sends are paced 20-45s apart; this bounds parallel checker calls when
// every mailbox in a campaign drains at once.
const MAX_CONCURRENT_CHECKS = 4

export interface SendTimeVerdict {
  /** Why the address is skipped. */
  reason: string
  /** Mailbox doesn't exist: suppress so no campaign retries it. */
  suppress: boolean
  /** Nothing can be verified right now: stop draining, keep rows pending. */
  stopDrain?: boolean
}

export interface SendTimeVerifyDeps {
  store: VerificationStore
  provider: MailboxVerifierProvider | null
  now?: number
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

function decide(check: MailboxCheck): SendTimeVerdict | null {
  if (isSendableVerdict(check.verdict)) return null
  return {
    reason: `${check.verdict}: ${check.reason}`,
    suppress: check.verdict === 'undeliverable',
  }
}

/** Why `email` must not be sent to now, or null to send it. */
export async function sendTimeVerdict(
  email: string,
  deps: SendTimeVerifyDeps = { store: supabaseVerificationStore, provider: getMailboxVerifier() }
): Promise<SendTimeVerdict | null> {
  const clean = normalizeEmail(email)
  const now = deps.now ?? Date.now()

  try {
    const history = (await deps.store.history?.([clean]))?.get(clean)
    // A reply, suppression or bounce excludes the address. Being an existing
    // active lead does not: it falls through to a fresh cached verdict, or to a
    // live provider check below — otherwise a campaign to contacts already in
    // the CRM (or a freshly uploaded list inserted as leads before dispatch)
    // would silently send nothing.
    if (history && history !== 'lead') return { reason: 'Excluded by ' + history, suppress: false }
    const cached = (await deps.store.lookup([clean])).get(clean)
    if (cached && isFreshCheck(cached, now)) return decide(cached)
  } catch (err) {
    return {
      reason: `Verification cache unavailable (${err instanceof Error ? err.message : String(err)})`,
      suppress: false,
      stopDrain: true,
    }
  }

  if (!deps.provider) {
    return { reason: 'No mailbox checker is configured (set MAILBOX_CHECKER_URL and MAILBOX_CHECKER_TOKEN)', suppress: false, stopDrain: true }
  }

  let check: MailboxCheck
  try {
    check = await withCheckSlot(() => deps.provider!.verifyOne(clean))
  } catch (err) {
    return {
      reason: `Mailbox verifier unavailable (${err instanceof Error ? err.message : String(err)})`,
      suppress: false,
      stopDrain: true,
    }
  }
  await deps.store.save([check]).catch((err) => {
    console.warn('[send-time-verify] Could not cache verdict for', clean, err)
  })
  return decide(check)
}
