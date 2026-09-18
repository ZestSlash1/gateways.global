import { NextRequest, NextResponse } from 'next/server'
import { runPlacementScanForCampaign, fetchActiveSeedAccounts } from '@/lib/server/inbox-placement-scanner'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'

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

  const url = new URL(req.url)
  const targetCampaignId = url.searchParams.get('campaign_id')?.trim()

  try {
    const seedAccounts = await fetchActiveSeedAccounts()
    if (seedAccounts.length === 0) {
      return NextResponse.json({
        ok: true,
        message: 'No seed accounts configured',
        scannedCampaigns: 0,
        results: [],
      })
    }

    const campaignIds: string[] = []
    if (targetCampaignId) {
      campaignIds.push(targetCampaignId)
    } else if (supabase) {
      // Find running or recently active campaigns from the past 24 hours
      const { data: activeCampaigns } = await supabase
        .from('campaigns')
        .select('id')
        .in('status', ['running', 'paused', 'completed'])
        .order('updated_at', { ascending: false })
        .limit(5)

      if (activeCampaigns) {
        for (const c of activeCampaigns) {
          if (c.id) campaignIds.push(String(c.id))
        }
      }
    }

    const allResults = []
    for (const cid of campaignIds) {
      const res = await runPlacementScanForCampaign(cid)
      allResults.push({ campaignId: cid, checks: res })
    }

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      seedAccountsCount: seedAccounts.length,
      scannedCampaigns: campaignIds.length,
      results: allResults,
    })
  } catch (err) {
    console.error('[inbox-placement-scan] Error scanning seed accounts:', err)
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
