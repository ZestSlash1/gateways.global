import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { evaluateSendReadiness } from '@/lib/readiness-check'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Server-side send readiness. The dashboard used to call evaluateSendReadiness()
 * directly from client components, where DNS lookups can't run -- so the
 * blacklist check silently fell back to "clean" in every browser.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const domain = new URL(req.url).searchParams.get('domain')?.trim() || 'gateways.global'
  try {
    const readiness = await evaluateSendReadiness(domain)
    return NextResponse.json({ ok: true, readiness })
  } catch (err) {
    console.error('[readiness] Evaluation failed:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
