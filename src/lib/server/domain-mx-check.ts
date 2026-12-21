import 'server-only'
import dns from 'node:dns'

export type DomainMailStatus = 'ok' | 'no-mail-server'
type Report = { route: 'mx' | 'fallback' | 'none' | 'unknown'; mailHost: string }
const cache = new Map<string, { data: Report; until: number }>()
const suffixes: [string, string[]][] = [
  ['Google', ['google.com', 'googlemail.com']],
  ['Microsoft', ['protection.outlook.com', 'olc.protection.outlook.com', 'hotmail.com']],
  ['Apple iCloud', ['icloud.com', 'me.com']],
  ['Yahoo', ['yahoodns.net', 'yahoo.com']],
  ['Proton', ['protonmail.ch', 'protonmail.com']],
  ['Zoho', ['zoho.com', 'zoho.eu', 'zoho.in']],
  ['Fastmail', ['messagingengine.com']],
]

function missing(err: unknown) {
  return ['ENOTFOUND','ENODATA'].includes((err as NodeJS.ErrnoException)?.code || '')
}

async function resolve(domain: string): Promise<Report> {
  const unknown: Report = { route: 'unknown', mailHost: 'DNS incomplete' }
  const none: Report = { route: 'none', mailHost: 'No mail route' }
  if (!domain) return none
  try {
    const mx = await dns.promises.resolveMx(domain)
    if (mx.length) {
      const first = mx.filter(r => r.exchange?.trim() && r.exchange.trim() !== '.').sort((a,b) => a.priority - b.priority)[0]
      if (!first) return none
      const host = first.exchange.toLowerCase().replace(/\.$/, '')
      const match = suffixes.find(([, domains]) => domains.some(d => host === d || host.endsWith('.' + d)))
      return { route: 'mx', mailHost: match?.[0] || 'Other MX' }
    }
  } catch (err) {
    if (!missing(err)) return unknown
  }
  const addresses = await Promise.allSettled([dns.promises.resolve4(domain), dns.promises.resolve6(domain)])
  if (addresses.some(a => a.status === 'fulfilled' && a.value.length)) return { route: 'fallback', mailHost: 'A / AAAA fallback' }
  return addresses.some(a => a.status === 'rejected' && !missing(a.reason)) ? unknown : none
}

export async function inspectDomain(domain: string): Promise<Report> {
  const key = domain.trim().toLowerCase()
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.data
  const data = await resolve(key)
  if (data.route !== 'unknown') {
    if (cache.size >= 100000) cache.delete(cache.keys().next().value!)
    cache.set(key, { data, until: Date.now() + 600000 })
  }
  return data
}

// Preserve legacy non-rejection on transient DNS errors. The validator uses route directly.
export async function checkDomainMailAcceptance(domain: string): Promise<DomainMailStatus> {
  return (await inspectDomain(domain)).route === 'none' ? 'no-mail-server' : 'ok'
}
export function clearDomainMxCache() { cache.clear() }
