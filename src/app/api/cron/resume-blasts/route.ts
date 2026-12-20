import { NextRequest, NextResponse } from 'next/server'
import { resumeStalledCampaigns } from '@/lib/server/blast-worker'
import { requireRole } from '@/lib/server/auth'
import { recordAutomationRun, withAutomationLock } from '@/lib/server/automation-runs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Same authorization scheme as /api/cron/warmup-advance:
 * - Bearer CRON_SECRET / CRON_API_KEY, or x-cron-secret header, or ?secret= query param
 * - An authenticated operator/admin session
 * - Unauthenticated only in local dev when no secret is configured
 */
async function verifyCronAuth(req: NextRequest): Promise<{ authorized: boolean; response?: NextResponse }> {
  const cronSecret =
    process.env.CRON_SECRET?.trim() ||
    process.env.CRON_API_KEY?.trim() ||
    process.env.WARMUP_ADVANCE_SECRET?.trim()

  const authHeader = req.headers.get('authorization')?.trim()
  const customHeader = req.headers.get('x-cron-secret')?.trim()
  const url = new URL(req.url)
  const querySecret =
    url.searchParams.get('secret')?.trim() ||
    url.searchParams.get('cron_secret')?.trim()

  if (cronSecret) {
    if (
      authHeader === `Bearer ${cronSecret}` ||
      customHeader === cronSecret ||
      querySecret === cronSecret
    ) {
      return { authorized: true }
    }
  }

  try {
    const auth = await requireRole(req, 'operator')
    if (!auth.errorResponse) {
      return { authorized: true }
    }
  } catch {
    // Non-fatal if session extraction fails
  }

  if (!cronSecret && process.env.NODE_ENV === 'development') {
    return { authorized: true }
  }

  return {
    authorized: false,
    response: NextResponse.json(
      { error: 'Unauthorized: Invalid or missing cron secret authorization', code: 'UNAUTHORIZED' },
      { status: 401 }
    ),
  }
}

async function handle(req: NextRequest) {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) {
    return auth.response
  }

  return withAutomationLock('resume-blasts', resume)
}

async function resume() {
  try {
    const results = await resumeStalledCampaigns()
    await recordAutomationRun('resume-blasts', 'Stalled blast resume', 'ok', {
      campaignsResumed: results.length,
    }).catch((err) => console.error('[resume-blasts] Failed to record automation run:', err))

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      campaignsResumed: results.length,
      results,
    })
  } catch (err) {
    console.error('[resume-blasts] Error during stalled-campaign resume:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  return handle(req)
}

export async function GET(req: NextRequest) {
  return handle(req)
}
