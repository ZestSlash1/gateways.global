import { NextRequest, NextResponse } from 'next/server'
import { getCampaignPlacementMetrics } from '@/lib/server/inbox-placement-scanner'
import { requireRole } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  // Allow viewer, operator, admin
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  const url = new URL(req.url)
  const campaignId = url.searchParams.get('campaign_id')?.trim()

  if (!campaignId) {
    return NextResponse.json(
      { error: 'Missing required query parameter: campaign_id' },
      { status: 400 }
    )
  }

  try {
    const metrics = await getCampaignPlacementMetrics(campaignId)
    return NextResponse.json({
      ok: true,
      campaignId,
      metrics,
    })
  } catch (err) {
    console.error('[campaign-placement] Error getting placement metrics:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
