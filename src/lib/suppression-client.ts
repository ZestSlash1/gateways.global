import type { SuppressedRecipient } from './suppression'

export interface FilterSuppressedResult {
  sendable: string[]
  suppressed: SuppressedRecipient[]
}

/**
 * Client-safe suppression check for 'use client' components.
 *
 * @/lib/suppression's filterSuppressed() talks to Listmonk via
 * @/lib/listmonk, which resolves its base URL from server-only env vars
 * (LISTMONK_API_URL, LISTMONK_API_TOKEN, ...). None of those are available
 * in a browser bundle, so calling it directly from the client silently
 * falls back to http://localhost:9000 on the *visitor's* machine - never
 * reaching the real Listmonk instance, and leaving large lead lists stuck
 * showing stale/default suppression results. This posts to a server route
 * instead, which has the real env vars and a real network path.
 *
 * Sent in chunks: the route refuses more than 20,000 addresses per request,
 * so a 21,648-row upload used to fail this check outright. Any failed chunk
 * fails the whole check (fail closed).
 */
export const SUPPRESSION_CHECK_CHUNK = 5000

export async function filterSuppressed(
  domain: string,
  emails: string[]
): Promise<FilterSuppressedResult> {
  const sendable: string[] = []
  const suppressed: SuppressedRecipient[] = []

  for (let i = 0; i < (emails?.length ?? 0); i += SUPPRESSION_CHECK_CHUNK) {
    const res = await fetch('/api/campaigns/suppression-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain, emails: emails.slice(i, i + SUPPRESSION_CHECK_CHUNK) }),
    })

    if (!res.ok) {
      throw new Error(`Suppression check failed (${res.status})`)
    }

    const data = await res.json()
    if (Array.isArray(data.sendable)) sendable.push(...data.sendable)
    if (Array.isArray(data.suppressed)) suppressed.push(...data.suppressed)
  }

  return { sendable, suppressed }
}
