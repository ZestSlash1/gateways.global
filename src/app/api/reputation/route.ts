import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import {
  getAdminReputationOverview,
  getVisitorReputationSummary,
} from '@/lib/server/reputation-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  // Allow viewer, operator, admin
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  const role = auth.user.role
  const url = new URL(req.url)
  const requestedScope = url.searchParams.get('scope')
  const campaignId = url.searchParams.get('campaign_id')?.trim()

  try {
    // If viewer or explicitly requested visitor scope, return redacted visitor summary
    if (role === 'viewer' || requestedScope === 'visitor') {
      const summary = await getVisitorReputationSummary(campaignId)
      return NextResponse.json({
        ok: true,
        role: 'viewer',
        reputation: summary,
      })
    }

    // Admin / operator overview
    const overview = await getAdminReputationOverview()
    return NextResponse.json({
      ok: true,
      role,
      reputation: overview,
    })
  } catch (err) {
    console.error('[api-reputation] Error fetching reputation data:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
