import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { goLiveRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'

export async function POST(request: NextRequest) {
  // 1. RBAC authentication guard (first statement)
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Enforce rate limit (using campaign_start 5/min limit)
  const rateLimit = await enforceRateLimit(request, 'campaign_start', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 3. Validate request body with Zod schema
  const rawBody = await request.json().catch(() => ({}))
  const parsed = goLiveRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const webhookUrl = process.env.N8N_GO_LIVE_WEBHOOK

  // n8n is optional: when it isn't configured (direct-SMTP deployments),
  // this route is just the "activation" step in the launch sequence — the
  // actual send happens via /api/campaigns/blast's direct-SMTP dispatch.
  if (!webhookUrl) {
    return NextResponse.json({ ok: true, skipped: 'n8n not configured, direct-SMTP dispatch in use' })
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed.data),
    })
    const text = await res.text().catch(() => '')
    return NextResponse.json({ ok: res.ok, status: res.status, body: text }, { status: res.ok ? 200 : 502 })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 })
  }
}
