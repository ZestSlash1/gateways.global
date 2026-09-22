import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Public origin that recipients can actually reach. Tracking and unsubscribe
 * links used to be built as `https://<sending domain>/...`, but the bare
 * sending domain (gateways.global) isn't served by this app at all -- only
 * mail.gateways.global is -- so every tracked link and unsubscribe link in
 * sent mail pointed at a dead host.
 */
export function getPublicBaseUrl(): string {
  const configured = process.env.PUBLIC_BASE_URL?.trim()
  return (configured || 'https://mail.gateways.global').replace(/\/+$/, '')
}

function getSigningSecret(): string | null {
  return process.env.UNSUBSCRIBE_SECRET?.trim() || process.env.CRON_SECRET?.trim() || null
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

function sign(email: string, secret: string): string {
  return createHmac('sha256', secret).update(email.toLowerCase().trim()).digest('base64url')
}

export function encodeEmailParam(email: string): string {
  return base64Url(email.toLowerCase().trim())
}

export function decodeEmailParam(encoded: string): string | null {
  try {
    const email = Buffer.from(encoded, 'base64url').toString('utf8')
    return email.includes('@') ? email : null
  } catch {
    return null
  }
}

/** Returns true when `token` is a valid signature for `email`. */
export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const secret = getSigningSecret()
  if (!secret || !token) return false
  const expected = Buffer.from(sign(email, secret))
  const given = Buffer.from(token)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/**
 * Builds the per-recipient unsubscribe URL. Signed (`e` + `t`) when a secret
 * is configured, so one-click POSTs can't be forged for arbitrary addresses;
 * falls back to the legacy `?email=` form otherwise, which the route still
 * accepts, rather than sending mail with no working opt-out at all.
 */
export function buildUnsubscribeUrl(email: string, campaignId?: string): string {
  const url = new URL('/api/unsubscribe', getPublicBaseUrl())
  const secret = getSigningSecret()
  if (secret) {
    url.searchParams.set('e', encodeEmailParam(email))
    url.searchParams.set('t', sign(email, secret))
  } else {
    url.searchParams.set('email', email.toLowerCase().trim())
  }
  if (campaignId) url.searchParams.set('c', campaignId)
  return url.toString()
}

/**
 * RFC 2369 / RFC 8058 headers. Gmail and Yahoo require one-click
 * List-Unsubscribe from anyone sending over 5,000 messages/day; without it,
 * bulk mail gets filtered regardless of warmup or authentication.
 *
 * HTTPS only, no mailto: variant -- nothing reads unsubscribe requests mailed
 * to the sending mailbox (bounce-scanner only parses DSNs), so advertising one
 * would be an opt-out that silently does nothing.
 */
export function buildListUnsubscribeHeaders(email: string, campaignId?: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${buildUnsubscribeUrl(email, campaignId)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}
