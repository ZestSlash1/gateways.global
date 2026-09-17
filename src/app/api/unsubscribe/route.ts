import { NextRequest, NextResponse } from 'next/server'
import { unsubscribeRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import { blocklistSubscriber } from '@/lib/listmonk'
import { insertSuppressionItem } from '@/lib/supabase'

async function handleUnsubscribe(
  email: string,
  domain: string,
  reason: string
): Promise<NextResponse> {
  // Listmonk's blocklist is what actually stops future sends (checked via
  // isBlocklisted()/filterSuppressed() before every campaign blast), so a
  // failure here must be reported as a failure - silently swallowing it and
  // returning ok:true would tell the recipient they're unsubscribed while
  // they're still on the send list.
  try {
    await blocklistSubscriber(email)
  } catch (err) {
    console.error('[Unsubscribe] Failed to blocklist in Listmonk:', err)
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to process unsubscribe request. Please try again or contact support.',
      },
      { status: 502 }
    )
  }

  // Best-effort durable audit trail in Supabase alongside the Listmonk
  // blocklist entry that actually gates sends. Non-fatal if it fails.
  try {
    await insertSuppressionItem({
      domain,
      email,
      reason: reason === 'link_click' || reason === 'unsubscribe' ? 'unsubscribe' : 'manual',
    })
  } catch (err) {
    console.error('[Unsubscribe] Failed to record audit entry in Supabase:', err)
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

export async function POST(req: NextRequest) {
  const rateLimit = await enforceRateLimit(req, 'unsubscribe')
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  const rawBody = await req.json().catch(() => ({}))
  const parsed = unsubscribeRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const { email, domain = 'gateways.global', reason = 'unsubscribe' } = parsed.data
  return handleUnsubscribe(email, domain, reason)
}

export async function GET(req: NextRequest) {
  const rateLimit = await enforceRateLimit(req, 'unsubscribe')
  if (rateLimit.errorResponse) return rateLimit.errorResponse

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
  return handleUnsubscribe(email, domain, reason)
}
