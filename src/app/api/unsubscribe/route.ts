import { NextRequest, NextResponse } from 'next/server'
import { unsubscribeRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import { blocklistSubscriber, getListmonkConfig } from '@/lib/listmonk'
import { insertSuppressionItem } from '@/lib/supabase'
import { decodeEmailParam, verifyUnsubscribeToken } from '@/lib/server/unsubscribe-link'

/**
 * Resolves a signed `?e=&t=` link (what outgoing mail now carries) to the
 * recipient's address. Returns null when the link isn't signed, and throws a
 * 400 response when it is signed but the signature doesn't match.
 */
function resolveSignedRecipient(searchParams: URLSearchParams): string | null | NextResponse {
  const encoded = searchParams.get('e')
  if (!encoded) return null
  const email = decodeEmailParam(encoded)
  if (!email || !verifyUnsubscribeToken(email, searchParams.get('t') || '')) {
    return NextResponse.json({ ok: false, error: 'Invalid or expired unsubscribe link' }, { status: 400 })
  }
  return email
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}

function htmlPage(title: string, body: string, status = 200): NextResponse {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F6F8FC;color:#0A041A;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}main{background:#fff;border-radius:16px;padding:32px;max-width:420px;box-shadow:0 4px 24px rgba(10,4,26,.06)}h1{font-size:20px;margin:0 0 12px}p{font-size:14px;line-height:1.5;color:#475569}button{margin-top:12px;background:#0A041A;color:#fff;border:0;border-radius:999px;padding:10px 20px;font-size:14px;cursor:pointer}</style></head><body><main>${body}</main></body></html>`
  return new NextResponse(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}

async function handleUnsubscribe(
  email: string,
  domain: string,
  reason: string
): Promise<NextResponse> {
  // Supabase suppression_list is what gates sends (checked by
  // filterSuppressed() before a campaign and by the blast worker before every
  // single email), so this write must succeed -- or the recipient is told
  // they're unsubscribed while still on the send list. A duplicate means
  // they're already suppressed, which is success.
  const { error } = await insertSuppressionItem({
    domain,
    email,
    reason: reason === 'link_click' || reason === 'unsubscribe' ? 'unsubscribe' : 'manual',
  })
  if (error && (error as { code?: string }).code !== '23505') {
    console.error('[Unsubscribe] Failed to record suppression:', error)
    return NextResponse.json(
      {
        ok: false,
        error: 'Failed to process unsubscribe request. Please try again or contact support.',
      },
      { status: 502 }
    )
  }

  // Mirror to Listmonk when it's configured; not required for correctness.
  if (getListmonkConfig().authHeader) {
    try {
      await blocklistSubscriber(email)
    } catch (err) {
      console.error('[Unsubscribe] Listmonk mirror failed (suppression already recorded):', err)
    }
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

  // RFC 8058 one-click: the mail provider POSTs `List-Unsubscribe=One-Click`
  // (form-encoded) to the exact URL from the List-Unsubscribe header, so the
  // recipient is identified by the signed query params, not the body. The
  // confirm page below submits the same way.
  const { searchParams } = new URL(req.url)
  const signed = resolveSignedRecipient(searchParams)
  if (signed instanceof NextResponse) return signed
  if (signed) {
    const resolvedDomain = (searchParams.get('d') || searchParams.get('domain') || 'gateways.global').trim().toLowerCase()
    const result = await handleUnsubscribe(signed, resolvedDomain, 'unsubscribe')
    const isForm = (req.headers.get('content-type') || '').includes('application/x-www-form-urlencoded')
    const fromConfirmPage = isForm && (await req.formData().catch(() => null))?.get('confirm') === '1'
    if (!fromConfirmPage) return result
    return result.ok
      ? htmlPage('Unsubscribed', `<h1>You're unsubscribed</h1><p>${escapeHtml(signed)} won't receive any more emails from us.</p>`)
      : htmlPage('Something went wrong', `<h1>Something went wrong</h1><p>We couldn't process your request. Please try again in a few minutes.</p>`, 502)
  }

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

  // Signed links from real mail: show a confirm button rather than acting on
  // GET. Link scanners (Microsoft Safe Links, corporate gateways) prefetch
  // every URL in a message, and would otherwise silently opt recipients out.
  const signed = resolveSignedRecipient(searchParams)
  if (signed instanceof NextResponse) return signed
  if (signed) {
    const action = `/api/unsubscribe?${searchParams.toString()}`
    return htmlPage(
      'Unsubscribe',
      `<h1>Unsubscribe</h1><p>Stop sending emails to <strong>${escapeHtml(signed)}</strong>?</p><form method="post" action="${escapeHtml(action)}"><input type="hidden" name="confirm" value="1"><button type="submit">Unsubscribe</button></form>`
    )
  }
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
