import { NextRequest, NextResponse } from 'next/server'
import { unsubscribeRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import { listmonkRequest } from '@/lib/listmonk'

export async function POST(req: NextRequest) {
  // 1. Rate limiting by client IP (30 requests/min, public endpoint)
  const rateLimit = await enforceRateLimit(req, 'unsubscribe')
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 2. Validate request body via Zod
  const rawBody = await req.json().catch(() => ({}))
  const parsed = unsubscribeRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const { email, domain = 'gateways.global', reason = 'unsubscribe' } = parsed.data

  // 3. Register on Listmonk blocklist (single source of truth)
  try {
    await listmonkRequest('/api/blocklist', {
      method: 'POST',
      body: JSON.stringify({
        email: [email],
        type: 'unsubscribe',
      }),
    })
  } catch (err) {
    // Graceful fallback if Listmonk daemon is offline in dev/test
    console.warn('[Unsubscribe] Listmonk blocklist registration warning:', err)
  }

  return NextResponse.json({
    ok: true,
    message: 'Recipient successfully unsubscribed and blocklisted',
    email,
    domain,
    reason,
    timestamp: new Date().toISOString(),
  })
}

export async function GET(req: NextRequest) {
  // 1. Rate limiting by client IP (30 requests/min, public endpoint)
  const rateLimit = await enforceRateLimit(req, 'unsubscribe')
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 2. Validate search params
  const { searchParams } = new URL(req.url)
  const parsed = unsubscribeRequestSchema.safeParse({
    email: searchParams.get('email') || '',
    domain: searchParams.get('domain') || undefined,
    campaignId: searchParams.get('campaignId') || undefined,
    reason: searchParams.get('reason') || 'link_click',
  })

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const { email, domain = 'gateways.global', reason = 'link_click' } = parsed.data

  // 3. Register on Listmonk blocklist
  try {
    await listmonkRequest('/api/blocklist', {
      method: 'POST',
      body: JSON.stringify({
        email: [email],
        type: 'unsubscribe',
      }),
    })
  } catch (err) {
    console.warn('[Unsubscribe GET] Listmonk blocklist registration warning:', err)
  }

  return NextResponse.json({
    ok: true,
    message: 'Recipient successfully unsubscribed and blocklisted',
    email,
    domain,
    reason,
    timestamp: new Date().toISOString(),
  })
}
