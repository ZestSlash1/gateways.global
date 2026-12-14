/**
 * Blacklist (RBL / DNSBL) lookup service.
 *
 * Checks the sending IP(s) against IP blocklists (Spamhaus ZEN, Barracuda,
 * SpamCop) and the domain itself against domain blocklists (Spamhaus DBL,
 * SURBL). Two things this deliberately does NOT do, both of which the
 * previous version did:
 *
 * - Check the domain's own A record as if it were the sending IP. The bare
 *   domain's web host (e.g. a registrar parking page) is not where mail comes
 *   from -- the sending IPs are what the domain's MX hosts resolve to, or
 *   SENDING_IPS when set explicitly.
 * - Report "clean" when a lookup fails. Spamhaus answers 127.255.255.254 to
 *   queries relayed through public/shared resolvers instead of an answer, so a
 *   failed or refused lookup is reported as status 'error', never 'clean'.
 *   Point DNSBL_RESOLVER at a resolver Spamhaus accepts (on the mail server,
 *   mailcow's own unbound container) to get real answers.
 */

export type BlacklistListingStatus = 'clean' | 'listed' | 'error'

export interface BlacklistListing {
  list: string
  status: BlacklistListingStatus
  /** The IP or domain that was looked up. */
  target?: string
  details?: string
}

export interface BlacklistCheckResult {
  listed: boolean
  /** True when at least one lookup failed, so `listed: false` isn't a full all-clear. */
  incomplete: boolean
  listings: BlacklistListing[]
}

interface RblProvider {
  name: string
  zone: string
  description: string
}

// IP-based blocklists: queried with the sending IP reversed (4.3.2.1.zone).
// (MXToolbox's rbl.mxtoolbox.com was dropped: it isn't a public DNSBL and
// never answers, so it could only ever report "clean".)
export const MAJOR_RBL_PROVIDERS: RblProvider[] = [
  { name: 'Spamhaus ZEN', zone: 'zen.spamhaus.org', description: 'Spamhaus ZEN (SBL, XBL, PBL)' },
  { name: 'Barracuda BRBL', zone: 'b.barracudacentral.org', description: 'Barracuda Reputation Block List' },
  { name: 'SpamCop SCBL', zone: 'bl.spamcop.net', description: 'SpamCop Blocking List' },
]

// Domain-based blocklists: queried with the domain itself (domain.zone).
export const DOMAIN_RBL_PROVIDERS: RblProvider[] = [
  { name: 'Spamhaus DBL', zone: 'dbl.spamhaus.org', description: 'Spamhaus Domain Block List' },
  { name: 'SURBL', zone: 'multi.surbl.org', description: 'SURBL multi (domain reputation)' },
]

interface CacheEntry {
  result: BlacklistCheckResult
  timestamp: number
}

// In-memory cache for blacklist checks (TTL: 10 minutes)
const blacklistCache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 10 * 60 * 1000

// Domains known to be test-blacklisted for simulation/testing
const MOCK_BLACKLISTED_DOMAINS = new Set([
  'blacklisted.com',
  'spam-domain.com',
  'rbl-blocked.org',
  'blocked-domain.com',
])

const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/

type Resolver = {
  resolve4(host: string): Promise<string[]>
  resolveMx(host: string): Promise<{ exchange: string; priority: number }[]>
}

async function getResolver(): Promise<Resolver | null> {
  if (typeof window !== 'undefined') return null
  const dns = await import('node:dns')
  const server = process.env.DNSBL_RESOLVER?.trim()
  if (!server) return dns.promises
  const resolver = new dns.promises.Resolver({ timeout: 3000, tries: 2 })
  resolver.setServers([server])
  return resolver
}

function isNoRecord(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException)?.code
  return code === 'ENOTFOUND' || code === 'ENODATA'
}

/**
 * Maps a DNSBL answer to listed/error. 127.255.255.x is Spamhaus's "query
 * refused / over limit" range and 127.0.0.1 is SURBL's "resolver blocked"
 * code -- neither is a listing. Anything outside 127/8 means a resolver is
 * rewriting NXDOMAIN answers, which makes every answer untrustworthy.
 */
function interpretAnswer(zone: string, addresses: string[]): { status: 'listed' | 'error'; code: string } {
  const code = addresses.join(', ')
  if (addresses.some((a) => !a.startsWith('127.'))) return { status: 'error', code }
  if (addresses.every((a) => a.startsWith('127.255.255.'))) return { status: 'error', code }
  if (zone.endsWith('surbl.org') && addresses.every((a) => a === '127.0.0.1')) return { status: 'error', code }
  return { status: 'listed', code }
}

async function queryList(
  resolver: Resolver,
  provider: RblProvider,
  query: string,
  target: string
): Promise<BlacklistListing> {
  try {
    const answer = await resolver.resolve4(`${query}.${provider.zone}`)
    const { status, code } = interpretAnswer(provider.zone, answer)
    return {
      list: provider.name,
      status,
      target,
      details:
        status === 'listed'
          ? `${target} is listed on ${provider.description} (${code}).`
          : `${provider.name} refused or garbled the lookup (${code}); result unknown. Check DNSBL_RESOLVER.`,
    }
  } catch (err) {
    if (isNoRecord(err)) {
      return { list: provider.name, status: 'clean', target, details: 'Not listed.' }
    }
    const code = (err as NodeJS.ErrnoException)?.code || String(err)
    return { list: provider.name, status: 'error', target, details: `Lookup failed (${code}); result unknown.` }
  }
}

/**
 * The IPs a domain's mail actually leaves from: SENDING_IPS if configured,
 * otherwise the A records of the domain's MX hosts (for a single-box mailcow
 * setup like this one, the MX host is also the outbound relay).
 */
export async function resolveSendingIps(domain: string): Promise<string[]> {
  const configured = (process.env.SENDING_IPS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => IPV4_RE.test(s))
  if (configured.length > 0) return configured

  const resolver = await getResolver()
  if (!resolver) return []
  try {
    const mx = await resolver.resolveMx(domain)
    const ips = await Promise.all(mx.map((m) => resolver.resolve4(m.exchange).catch(() => [] as string[])))
    return Array.from(new Set(ips.flat())).sort()
  } catch {
    return []
  }
}

function summarize(listings: BlacklistListing[]): BlacklistCheckResult {
  return {
    listed: listings.some((l) => l.status === 'listed'),
    incomplete: listings.some((l) => l.status === 'error'),
    listings,
  }
}

/**
 * Checks a sending domain (its sending IPs + the domain itself) or a single
 * IP against the blocklists above.
 */
export async function checkBlacklists(
  domainOrIp: string,
  options: { bypassCache?: boolean; simulatedListedList?: string[] } = {}
): Promise<BlacklistCheckResult> {
  const target = (domainOrIp || 'gateways.global').toLowerCase().trim()

  // 1. Check cache
  if (!options.bypassCache) {
    const cached = blacklistCache.get(target)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.result
    }
  }

  // 2. Handle simulated mock/test listed domains or custom options
  if (options.simulatedListedList && options.simulatedListedList.length > 0) {
    const listings: BlacklistListing[] = MAJOR_RBL_PROVIDERS.map((provider) => {
      const isListed = options.simulatedListedList!.includes(provider.name) || options.simulatedListedList!.includes(provider.zone)
      return {
        list: provider.name,
        status: isListed ? 'listed' : 'clean',
        target,
        details: isListed
          ? `Host is listed on ${provider.description}. Outbound reputation degraded.`
          : 'Clean. No listing detected.',
      }
    })
    const result = summarize(listings)
    blacklistCache.set(target, { result, timestamp: Date.now() })
    return result
  }

  if (MOCK_BLACKLISTED_DOMAINS.has(target)) {
    const listings: BlacklistListing[] = MAJOR_RBL_PROVIDERS.map((provider, idx) => ({
      list: provider.name,
      status: idx === 0 || idx === 1 ? 'listed' : 'clean',
      target,
      details:
        idx === 0 || idx === 1
          ? `Host is listed on ${provider.description}. Outbound reputation degraded.`
          : 'Clean. No listing detected.',
    }))
    const result = summarize(listings)
    blacklistCache.set(target, { result, timestamp: Date.now() })
    return result
  }

  // 3. Live lookups. Not cached when incomplete, so a transient resolver
  // failure isn't pinned for the full TTL.
  const resolver = await getResolver()
  if (!resolver) {
    return summarize(
      [...MAJOR_RBL_PROVIDERS, ...DOMAIN_RBL_PROVIDERS].map((p) => ({
        list: p.name,
        status: 'error' as const,
        target,
        details: 'Blacklist lookups can only run server-side.',
      }))
    )
  }

  const isIp = IPV4_RE.test(target)
  const ips = isIp ? [target] : await resolveSendingIps(target)

  const lookups: Promise<BlacklistListing>[] = []
  if (ips.length === 0) {
    lookups.push(
      Promise.resolve({
        list: 'Sending IP',
        status: 'error' as const,
        target,
        details: `Could not determine the sending IP for ${target} (no MX host resolved). Set SENDING_IPS.`,
      })
    )
  }
  for (const ip of ips) {
    const reversed = ip.split('.').reverse().join('.')
    for (const provider of MAJOR_RBL_PROVIDERS) lookups.push(queryList(resolver, provider, reversed, ip))
  }
  if (!isIp) {
    for (const provider of DOMAIN_RBL_PROVIDERS) lookups.push(queryList(resolver, provider, target, target))
  }

  const result = summarize(await Promise.all(lookups))
  if (!result.incomplete) blacklistCache.set(target, { result, timestamp: Date.now() })
  return result
}

/**
 * Clears the in-memory blacklist check cache (useful for testing and manual refresh).
 */
export function clearBlacklistCache(): void {
  blacklistCache.clear()
}
