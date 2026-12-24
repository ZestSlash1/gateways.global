import { NextRequest, NextResponse } from 'next/server'
import { runReputationScan } from '@/lib/server/reputation-service'
import { requireRole } from '@/lib/server/auth'
import { recordAutomationRun } from '@/lib/server/automation-runs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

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
    // Non-fatal
  }

  if (!cronSecret && (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')) {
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

  try {
    // Always a fresh sweep: the previous version read back the last stored
    // result per IP, so once a check existed the scheduled "scan" never
    // queried the blocklists again.
    const scan = await runReputationScan()
    await recordAutomationRun(
      'reputation-scan',
      'Blocklist scan',
      scan.listed ? 'listed' : scan.incomplete ? 'incomplete' : 'ok',
      {
        domain: scan.domain,
        listed: scan.listed,
        incomplete: scan.incomplete,
        checkedAt: scan.checkedAt,
      }
    ).catch((err) => console.error('[reputation-scan] Failed to record automation run:', err))

    return NextResponse.json({
      ok: true,
      timestamp: scan.checkedAt,
      domain: scan.domain,
      listed: scan.listed,
      incomplete: scan.incomplete,
      ips: scan.ips.map((i) => ({
        id: i.ipId,
        ip: i.ipAddress,
        label: i.label,
        listed: i.listed,
        listings: i.listings,
      })),
      domainListings: scan.domainListings,
    })
  } catch (err) {
    console.error('[reputation-scan] Error running reputation scan:', err)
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
