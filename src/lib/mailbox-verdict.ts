/**
 * What a mailbox check concluded about one address. Shared by the Validator
 * page (browser) and the send-time gate (server), so "valid" means the same
 * thing everywhere: a verifier checked this mailbox and confirmed it exists.
 *
 * Syntax and MX checks never produce a verdict. A well-formed address on a
 * domain with mail servers is "unverified", not "deliverable": on consumer
 * ISP lists about half of those turn out to be dead or disabled mailboxes.
 */
export type MailboxVerdict = 'deliverable' | 'undeliverable' | 'risky' | 'unknown'

export interface MailboxCheck {
  email: string
  verdict: MailboxVerdict
  /** The checker's own status, kept for audits (e.g. "smtp_550_5.1.1", "yahoo_hosted"). */
  providerStatus: string
  reason: string
  provider: string
  isCatchAll: boolean
  isDisposable: boolean
  isRoleAccount: boolean
  /** ISO timestamp of the check. */
  checkedAt: string
}

/** A confirmed verdict is reused for this long before the mailbox is checked again. */
export const VERIFICATION_MAX_AGE_DAYS = 30
/** "unknown" usually means the mail server deferred us; retry it sooner. */
export const UNKNOWN_MAX_AGE_HOURS = 24

export function isFreshCheck(
  check: Pick<MailboxCheck, 'verdict' | 'checkedAt'> & { providerStatus?: string },
  now = Date.now()
): boolean {
  if (check.providerStatus === 'dns_error') return false
  const at = Date.parse(check.checkedAt)
  if (!Number.isFinite(at)) return false
  const maxAgeMs =
    check.verdict === 'unknown'
      ? UNKNOWN_MAX_AGE_HOURS * 3600_000
      : VERIFICATION_MAX_AGE_DAYS * 86_400_000
  return now - at <= maxAgeMs
}

/** Only a confirmed mailbox may be sent to. */
export function isSendableVerdict(verdict: MailboxVerdict): boolean {
  return verdict === 'deliverable'
}

export function normalizeEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

/**
 * Checker statuses meaning "this address can't be checked for free", as
 * opposed to "the check was tried and got no clear answer":
 *   yahoo_hosted   Yahoo/AOL-hosted mail accepts every address during SMTP
 *   not_checkable  the mail server refuses checks from the checker's IP
 */
export const UNCHECKABLE_STATUSES: ReadonlySet<string> = new Set(['yahoo_hosted', 'not_checkable'])
