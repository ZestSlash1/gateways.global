import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import {
  planDistribution,
  launchDistribution,
  DistributionRefusedError,
} from '@/lib/server/fleet-distribution'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_LEADS = 50000

/**
 * POST /api/fleet/distribute
 *   { action: 'plan', leadCount, dotIds? }  -> which Dots get how many leads (read-only)
 *   { action: 'launch', title, leads, dotIds?, content } -> one mission + campaign per Dot, sending starts
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  const dotIds: string[] | undefined = Array.isArray(body?.dotIds)
    ? body.dotIds.filter((d: unknown): d is string => typeof d === 'string')
    : undefined

  try {
    if (body?.action === 'plan') {
      const plan = await planDistribution(Number(body.leadCount) || 0, dotIds)
      return NextResponse.json({ ok: true, plan })
    }

    if (body?.action === 'launch') {
      // Same limiter as a single campaign launch: this starts real sends.
      const rateLimit = await enforceRateLimit(req, 'campaign_start', auth.user.id)
      if (rateLimit.errorResponse) return rateLimit.errorResponse

      const leads = Array.isArray(body.leads) ? body.leads.filter((l: unknown) => l && typeof (l as { email?: unknown }).email === 'string') : []
      if (leads.length > MAX_LEADS) {
        return NextResponse.json({ ok: false, error: `Too many leads in one launch (max ${MAX_LEADS}).` }, { status: 400 })
      }
      const result = await launchDistribution({
        title: String(body.title || '').trim() || 'Master list outreach',
        leads,
        dotIds,
        content: {
          mode: body.content?.mode === 'own' ? 'own' : 'shared',
          subject: String(body.content?.subject || ''),
          bodyHtml: String(body.content?.bodyHtml || ''),
          aiFallbackText: body.content?.aiFallbackText ? String(body.content.aiFallbackText) : undefined,
        },
      })
      return NextResponse.json({ ok: true, ...result })
    }

    return NextResponse.json({ ok: false, error: "action must be 'plan' or 'launch'" }, { status: 400 })
  } catch (err) {
    const refused = err instanceof DistributionRefusedError
    if (!refused) console.error('[fleet/distribute] failed:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: refused ? 422 : 500 }
    )
  }
}
