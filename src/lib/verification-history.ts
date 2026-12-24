import { isFreshCheck, normalizeEmail, type MailboxCheck } from './mailbox-verdict'
import type { ContactRecord, ParseResult } from './csv-importer'

/** This read must never create a paid job or a live mailbox check. */
export async function lookupHistory(emails: string[], signal?: AbortSignal, excluded?: Map<string, string>): Promise<Map<string, MailboxCheck>> {
  const unique = Array.from(new Set(emails.map(normalizeEmail).filter(Boolean)))
  const checks = new Map<string, MailboxCheck>()
  for (let i = 0; i < unique.length; i += 5000) {
    const response = await fetch('/api/leads/verify', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: unique.slice(i, i + 5000), lookupOnly: true }),
    })
    if (!response.ok) throw new Error('Mailbox history unavailable (HTTP ' + response.status + ')')
    const { verdicts, excluded: skipped } = await response.json()
    if (!Array.isArray(verdicts)) throw new Error('Incomplete mailbox history response')
    for (const row of skipped || []) excluded?.set(row.email, row.source)
    for (const check of verdicts as MailboxCheck[]) {
      if (isFreshCheck(check)) checks.set(normalizeEmail(check.email), check)
    }
  }
  return checks
}

/** Syntax, domain and suppression failures always take precedence over the cache. */
export function applyVerifiedAudience(audit: ParseResult, checks: Map<string, MailboxCheck>): ParseResult {
  const counts = { deliverable: 0, risky: 0, undeliverable: 0, unverifiable: 0 }
  const contacts = audit.contacts.map((contact): ContactRecord => {
    if (!['valid', 'deliverable'].includes(contact.status)) return contact
    const hit = checks.get(normalizeEmail(contact.email))
    const status = hit && isFreshCheck(hit) && hit.verdict !== 'unknown'
      ? hit.verdict : 'unverifiable'
    counts[status]++
    return { ...contact, status, bounceReason: hit?.reason || 'No current mailbox verdict' }
  })
  return { ...audit, ...counts, valid: counts.deliverable, contacts }
}
