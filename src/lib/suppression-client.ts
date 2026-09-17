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
 */
export async function filterSuppressed(
  domain: string,
  emails: string[]
): Promise<FilterSuppressedResult> {
  if (!emails || emails.length === 0) {
    return { sendable: [], suppressed: [] }
  }

  const res = await fetch('/api/campaigns/suppression-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain, emails }),
  })

  if (!res.ok) {
    throw new Error(`Suppression check failed (${res.status})`)
  }

  const data = await res.json()
  return {
    sendable: Array.isArray(data.sendable) ? data.sendable : [],
    suppressed: Array.isArray(data.suppressed) ? data.suppressed : [],
  }
}
