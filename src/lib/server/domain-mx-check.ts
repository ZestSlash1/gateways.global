import 'server-only'
import dns from 'node:dns'

export type DomainMailStatus = 'ok' | 'no-mail-server'

interface CacheEntry {
  status: DomainMailStatus
  timestamp: number
}

// Matches blacklist-check.ts's CACHE_TTL_MS: long enough to dedupe repeated
// domains within one upload, short enough that a domain's mail server coming
// back online isn't stuck "dead" for the reviewer.
const CACHE_TTL_MS = 10 * 60 * 1000
const domainCache = new Map<string, CacheEntry>()

function isDefinitiveNoRecords(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException)?.code
  return code === 'ENOTFOUND' || code === 'ENODATA'
}

async function inspectMxRecords(domain: string): Promise<'valid' | 'null-mx' | 'empty'> {
  const records = await dns.promises.resolveMx(domain)
  if (records.length === 0) return 'empty'
  // RFC 7505 Null MX: a single MX record with priority 0 and exchange "." or ""
  // explicitly declares that the domain accepts no email (must NOT fall back to A/AAAA).
  const isNullMx =
    records.length === 1 &&
    records[0].priority === 0 &&
    (!records[0].exchange || records[0].exchange.trim() === '' || records[0].exchange.trim() === '.')
  if (isNullMx) return 'null-mx'
  const validRecords = records.filter((r) => r.exchange && r.exchange.trim() !== '' && r.exchange.trim() !== '.')
  return validRecords.length > 0 ? 'valid' : 'null-mx'
}

async function hasFallbackAddressRecord(domain: string): Promise<boolean> {
  // RFC 5321 §5.1: when a domain has no MX, a direct A/AAAA record is an
  // implicit MX of the domain itself.
  const [v4, v6] = await Promise.all([
    dns.promises.resolve4(domain).catch(() => []),
    dns.promises.resolve6(domain).catch(() => []),
  ])
  return v4.length > 0 || v6.length > 0
}

/**
 * Resolves whether a domain can accept mail via DNS only (MX, with the RFC
 * 5321 A/AAAA fallback) - never live SMTP probing, see design.md's Non-Goals.
 * Fails open to 'ok' on a transient resolver error so a DNS timeout never
 * silently excludes a real lead; only a definitive NXDOMAIN/no-data result
 * (for both MX and the fallback) is classified 'no-mail-server'.
 */
export async function checkDomainMailAcceptance(domain: string): Promise<DomainMailStatus> {
  const normalized = (domain || '').toLowerCase().trim()
  if (!normalized) return 'no-mail-server'

  const cached = domainCache.get(normalized)
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.status
  }

  const status = await resolveStatus(normalized)
  domainCache.set(normalized, { status, timestamp: Date.now() })
  return status
}

async function resolveStatus(domain: string): Promise<DomainMailStatus> {
  try {
    const mxState = await inspectMxRecords(domain)
    if (mxState === 'valid') return 'ok'
    if (mxState === 'null-mx') return 'no-mail-server'
    // MX resolved with zero records (rare, but distinct from ENODATA) - still
    // check the fallback before giving up.
    return (await hasFallbackAddressRecord(domain)) ? 'ok' : 'no-mail-server'
  } catch (err) {
    if (!isDefinitiveNoRecords(err)) {
      // Transient resolver error (timeout, SERVFAIL, connection refused, ...) -
      // fail open rather than excluding a real lead over a network blip.
      return 'ok'
    }
    try {
      return (await hasFallbackAddressRecord(domain)) ? 'ok' : 'no-mail-server'
    } catch {
      return 'ok'
    }
  }
}

/** Clears the in-memory cache - for tests and manual refresh. */
export function clearDomainMxCache(): void {
  domainCache.clear()
}
