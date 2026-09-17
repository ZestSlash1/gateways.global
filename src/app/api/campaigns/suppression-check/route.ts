import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { filterSuppressed } from '@/lib/suppression'

const MAX_EMAILS_PER_REQUEST = 20000

/**
 * Runs the suppression/blocklist check server-side instead of in the
 * browser. filterSuppressed() talks to Listmonk using server-only env vars
 * (LISTMONK_API_URL etc.) that are never available in a client bundle -
 * calling it directly from 'use client' components silently resolves the
 * base URL to the visiting browser's own localhost:9000, which never
 * reaches the real Listmonk instance. Routing through this endpoint gives
 * it a real network path and real credentials.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const rawBody = await request.json().catch(() => ({}))
  const domain = typeof rawBody?.domain === 'string' ? rawBody.domain : 'gateways.global'
  const emails = Array.isArray(rawBody?.emails)
    ? rawBody.emails.filter((e: unknown): e is string => typeof e === 'string')
    : []

  if (emails.length === 0) {
    return NextResponse.json({ sendable: [], suppressed: [] })
  }

  if (emails.length > MAX_EMAILS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Too many emails in a single request (max ${MAX_EMAILS_PER_REQUEST})` },
      { status: 400 }
    )
  }

  try {
    const result = await filterSuppressed(domain, emails)
    return NextResponse.json(result)
  } catch (err) {
    console.error('[suppression-check] filterSuppressed failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Suppression check failed' },
      { status: 500 }
    )
  }
}
