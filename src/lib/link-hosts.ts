/**
 * links.<domain> hosts: each sending domain serves its own unsubscribe and
 * tracking links, so one domain's mail never links to another domain (or to
 * the brand's dashboard). Caddy issues their HTTPS certificates on demand,
 * asking /api/link-hosts/allowed first.
 */

const LINK_HOST = /^links\.((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/

/** The sending domain behind a links.<domain> host name, or null if the name isn't one. */
export function linkHostBaseDomain(host: string): string | null {
  const m = String(host || '').trim().toLowerCase().replace(/\.$/, '').match(LINK_HOST)
  return m ? m[1] : null
}

/**
 * The domain whose mail links to the main app (PUBLIC_BASE_URL) instead of a
 * links.<domain> host: mail.gateways.global -> gateways.global.
 */
export function brandDomain(publicBaseUrl: string): string | null {
  try {
    const host = new URL(publicBaseUrl).hostname.toLowerCase()
    const parts = host.split('.')
    return parts.length > 2 ? parts.slice(1).join('.') : host
  } catch {
    return null
  }
}
