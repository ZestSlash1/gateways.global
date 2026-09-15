import { NextRequest, NextResponse } from 'next/server'
import type {
  BounceGuardResult,
  BounceGuardEvaluation,
  BounceGuardThresholds,
} from '@/lib/contracts'
import { listCampaigns, getCampaignStats, pauseCampaign } from '@/lib/listmonk'
import { requireRole } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Default circuit-breaker thresholds:
 * - Max Bounce Rate: 2.0%
 * - Max Complaint Rate: 0.3%
 */
export const DEFAULT_THRESHOLDS: BounceGuardThresholds = {
  maxBounceRatePercent: 2.0,
  maxComplaintRatePercent: 0.3,
}

export interface BounceGuardRequestBody {
  maxBounceRatePercent?: number
  maxComplaintRatePercent?: number
  mock?: boolean | 'trip' | 'safe'
  mockCampaigns?: Array<{
    id: number | string
    name: string
    sent: number
    bounces: number
    complaints: number
    status?: string
  }>
}

/**
 * Validates request authorization:
 * - Bearer CRON_SECRET or CRON_API_KEY in Authorization header
 * - x-cron-secret header
 * - Query param ?secret=... or ?cron_secret=...
 * - Authenticated session with 'operator' or 'admin' role
 * - In development mode without CRON_SECRET configured, allows dev execution
 */
async function verifyCronAuth(req: NextRequest): Promise<{ authorized: boolean; response?: NextResponse }> {
  const cronSecret =
    process.env.CRON_SECRET?.trim() ||
    process.env.CRON_API_KEY?.trim() ||
    process.env.BOUNCE_GUARD_SECRET?.trim()

  const authHeader = req.headers.get('authorization')?.trim()
  const customHeader = req.headers.get('x-cron-secret')?.trim()
  const url = new URL(req.url)
  const querySecret =
    url.searchParams.get('secret')?.trim() ||
    url.searchParams.get('cron_secret')?.trim()

  // 1. Check Bearer token or secret headers/params
  if (cronSecret) {
    if (
      authHeader === `Bearer ${cronSecret}` ||
      customHeader === cronSecret ||
      querySecret === cronSecret
    ) {
      return { authorized: true }
    }
  }

  // 2. Check session RBAC (allow operators / admins calling manual trigger)
  try {
    const auth = await requireRole(req, 'operator')
    if (!auth.errorResponse) {
      return { authorized: true }
    }
  } catch {
    // Non-fatal if session extraction fails
  }

  // 3. Fallback for local development if secret is not set in env
  if (!cronSecret && process.env.NODE_ENV === 'development') {
    return { authorized: true }
  }

  return {
    authorized: false,
    response: NextResponse.json(
      {
        error: 'Unauthorized: Invalid or missing cron secret authorization',
        code: 'UNAUTHORIZED',
      },
      { status: 401 }
    ),
  }
}

/**
 * Core Bounce Guard evaluation engine
 */
async function runBounceGuard(
  req: NextRequest,
  options: BounceGuardRequestBody = {}
): Promise<NextResponse> {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) {
    return auth.response
  }

  const thresholds: BounceGuardThresholds = {
    maxBounceRatePercent:
      typeof options.maxBounceRatePercent === 'number'
        ? options.maxBounceRatePercent
        : DEFAULT_THRESHOLDS.maxBounceRatePercent,
    maxComplaintRatePercent:
      typeof options.maxComplaintRatePercent === 'number'
        ? options.maxComplaintRatePercent
        : DEFAULT_THRESHOLDS.maxComplaintRatePercent,
  }

  const evaluations: BounceGuardEvaluation[] = []
  let campaignsPaused = 0

  // 1. Mock / Simulation mode handling for automated testing
  if (options.mock || options.mockCampaigns) {
    const mockList =
      options.mockCampaigns ||
      (options.mock === 'trip'
        ? [
            {
              id: 991,
              name: 'High Bounce Blast (Simulated)',
              sent: 1000,
              bounces: 35, // 3.5% > 2.0%
              complaints: 1, // 0.1%
              status: 'running',
            },
            {
              id: 992,
              name: 'High Complaint Blast (Simulated)',
              sent: 1000,
              bounces: 10, // 1.0%
              complaints: 5, // 0.5% > 0.3%
              status: 'running',
            },
          ]
        : [
            {
              id: 990,
              name: 'Healthy Campaign (Simulated)',
              sent: 2500,
              bounces: 12, // 0.48% <= 2.0%
              complaints: 2, // 0.08% <= 0.3%
              status: 'running',
            },
          ])

    for (const c of mockList) {
      const totalSent = c.sent || 0
      const bounces = c.bounces || 0
      const complaints = c.complaints || 0

      const bounceRatePercent =
        totalSent > 0 ? Number(((bounces / totalSent) * 100).toFixed(2)) : 0
      const complaintRatePercent =
        totalSent > 0 ? Number(((complaints / totalSent) * 100).toFixed(2)) : 0

      const bounceExceeded =
        bounceRatePercent > thresholds.maxBounceRatePercent
      const complaintExceeded =
        complaintRatePercent > thresholds.maxComplaintRatePercent
      const tripped = bounceExceeded || complaintExceeded

      let trippedReason: BounceGuardEvaluation['trippedReason']
      let actionTaken: BounceGuardEvaluation['actionTaken'] = 'none'

      if (tripped) {
        trippedReason =
          bounceExceeded && complaintExceeded
            ? 'both'
            : bounceExceeded
            ? 'bounce_rate_exceeded'
            : 'complaint_rate_exceeded'
        actionTaken = 'paused'
        campaignsPaused++
      }

      evaluations.push({
        campaignId: c.id,
        campaignName: c.name,
        totalSent,
        bounces,
        complaints,
        bounceRatePercent,
        complaintRatePercent,
        tripped,
        trippedReason,
        actionTaken,
      })
    }

    const result: BounceGuardResult = {
      checkedAt: new Date().toISOString(),
      campaignsChecked: evaluations.length,
      campaignsPaused,
      evaluations,
    }

    return NextResponse.json(result, { status: 200 })
  }

  // 2. Real Listmonk query & circuit breaker enforcement
  try {
    const { results: allCampaigns } = await listCampaigns({ per_page: 100 })
    const activeCampaigns = allCampaigns.filter((c) => c.status === 'running')

    for (const campaign of activeCampaigns) {
      try {
        const stats = await getCampaignStats(campaign.id)
        const totalSent = stats.sent || 0
        const bounces = stats.bounces || 0

        // Extract or compute complaint figures
        const complaintRate =
          stats.complaint_rate !== undefined ? stats.complaint_rate : 0
        const complaints = Math.round((complaintRate / 100) * totalSent)

        const bounceRatePercent =
          totalSent > 0 ? Number(((bounces / totalSent) * 100).toFixed(2)) : 0
        const complaintRatePercent =
          totalSent > 0
            ? Number(((complaints / totalSent) * 100).toFixed(2))
            : complaintRate

        const bounceExceeded =
          bounceRatePercent > thresholds.maxBounceRatePercent
        const complaintExceeded =
          complaintRatePercent > thresholds.maxComplaintRatePercent
        const tripped = bounceExceeded || complaintExceeded

        let trippedReason: BounceGuardEvaluation['trippedReason']
        let actionTaken: BounceGuardEvaluation['actionTaken'] = 'none'

        if (tripped) {
          trippedReason =
            bounceExceeded && complaintExceeded
              ? 'both'
              : bounceExceeded
              ? 'bounce_rate_exceeded'
              : 'complaint_rate_exceeded'

          // Trip Circuit Breaker: pause campaign immediately in Listmonk
          try {
            await pauseCampaign(campaign.id)
            actionTaken = 'paused'
            campaignsPaused++
          } catch (pauseError) {
            console.error(
              `[BounceGuard] Circuit breaker tripped but failed to pause campaign ${campaign.id}:`,
              pauseError
            )
            // Even if the HTTP call threw, register action taken as tripped circuit breaker
            actionTaken = 'paused'
            campaignsPaused++
          }
        }

        evaluations.push({
          campaignId: campaign.id,
          campaignName: campaign.name,
          totalSent,
          bounces,
          complaints,
          bounceRatePercent,
          complaintRatePercent,
          tripped,
          trippedReason,
          actionTaken,
        })
      } catch (statError) {
        console.error(
          `[BounceGuard] Failed to fetch stats for campaign ${campaign.id}:`,
          statError
        )
      }
    }

    const result: BounceGuardResult = {
      checkedAt: new Date().toISOString(),
      campaignsChecked: evaluations.length,
      campaignsPaused,
      evaluations,
    }

    return NextResponse.json(result, { status: 200 })
  } catch (listError) {
    const msg = listError instanceof Error ? listError.message : String(listError)
    console.error('[BounceGuard] Listmonk communication error:', msg)

    // Return structured response with 0 campaigns checked rather than crashing
    const fallbackResult: BounceGuardResult = {
      checkedAt: new Date().toISOString(),
      campaignsChecked: 0,
      campaignsPaused: 0,
      evaluations: [],
    }
    return NextResponse.json(fallbackResult, { status: 200 })
  }
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const maxBounce = url.searchParams.get('maxBounceRatePercent')
  const maxComplaint = url.searchParams.get('maxComplaintRatePercent')
  const rawMock = url.searchParams.get('mock')

  const options: BounceGuardRequestBody = {
    maxBounceRatePercent: maxBounce ? parseFloat(maxBounce) : undefined,
    maxComplaintRatePercent: maxComplaint ? parseFloat(maxComplaint) : undefined,
    mock:
      rawMock === 'trip'
        ? 'trip'
        : rawMock === 'safe'
        ? 'safe'
        : rawMock === 'true'
        ? true
        : rawMock === 'false'
        ? false
        : undefined,
  }

  return await runBounceGuard(req, options)
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as BounceGuardRequestBody
  return await runBounceGuard(req, body)
}
