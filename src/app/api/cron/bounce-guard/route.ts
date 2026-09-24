import { NextRequest, NextResponse } from 'next/server'
import { stripMockOptions } from '@/lib/mock-guard'
import type {
  BounceGuardResult,
  BounceGuardEvaluation,
  BounceGuardThresholds,
} from '@/lib/contracts'
import { supabase, updateCampaignStatus } from '@/lib/supabase'
import { requireRole } from '@/lib/server/auth'
import { notifyMobileOperatorsBounceGuard } from '@/app/api/mobile/notifications'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Default circuit-breaker thresholds:
 * - Max Bounce Rate: 2.0%
 * - Max Complaint Rate: 0.3%
 */
// Not exported: a route module may only export handlers and route config
// (an extra export fails `next build`'s route type check).
const DEFAULT_THRESHOLDS: BounceGuardThresholds = {
  maxBounceRatePercent: 2.0,
  maxComplaintRatePercent: 0.3,
}

export interface BounceGuardRequestBody {
  domain?: string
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
  requestedOptions: BounceGuardRequestBody = {}
): Promise<NextResponse> {
  const options = stripMockOptions(requestedOptions)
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
        // Amendment 4: Bounce-guard notification is try/catch and fire-and-forget
        // (failure never blocks pause or fails cron).
        try {
          notifyMobileOperatorsBounceGuard({
            campaignId: c.id,
            campaignName: c.name,
            bounceRate: bounceRatePercent,
            reason: trippedReason,
          }).catch((err) => {
            console.error('[BounceGuard Notification] Background dispatch failed:', err)
          })
        } catch (err) {
          console.error('[BounceGuard Notification] Dispatch error:', err)
        }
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

  // 2. Real campaign query & circuit breaker enforcement.
  // Campaigns are sent via direct SMTP (see @/lib/server/mailer), not
  // through Listmonk - so the source of truth for "what's running" and its
  // bounce count is this app's own Supabase `campaigns` table (updated by
  // /api/cron/process-bounces as bounces are detected), not Listmonk.
  try {
    const domain = options.domain || 'gateways.global'
    // Read errors throw (-> 500, so the timer's curl -f fails visibly). The
    // list helper returned [] on error, which reported "0 campaigns checked"
    // and silently disarmed the breaker.
    if (!supabase) throw new Error('Supabase is not configured')
    const { data: activeCampaigns, error: readError } = await supabase
      .from('campaigns')
      .select('id, name, sent_count, bounced_count')
      .eq('domain', domain)
      .eq('status', 'running')
    if (readError) throw new Error(`campaigns read failed: ${readError.message}`)

    for (const campaign of activeCampaigns || []) {
      const totalSent = campaign.sent_count || 0
      const bounces = campaign.bounced_count || 0

      // No spam-complaint pipeline is wired up yet (would need ISP feedback
      // loops, independent of bounce detection) - report honestly as 0
      // rather than fabricating a number, so this half of the breaker never
      // trips until that data actually exists.
      const complaints = 0

      const bounceRatePercent =
        totalSent > 0 ? Number(((bounces / totalSent) * 100).toFixed(2)) : 0
      const complaintRatePercent = 0

      const bounceExceeded = totalSent > 0 && bounceRatePercent > thresholds.maxBounceRatePercent
      const complaintExceeded = false
      const tripped = bounceExceeded || complaintExceeded

      let trippedReason: BounceGuardEvaluation['trippedReason']
      let actionTaken: BounceGuardEvaluation['actionTaken'] = 'none'

      if (tripped) {
        trippedReason = bounceExceeded ? 'bounce_rate_exceeded' : 'complaint_rate_exceeded'

        const pauseResult = await updateCampaignStatus(String(campaign.id), 'paused')
        if (pauseResult.ok) {
          actionTaken = 'paused'
          campaignsPaused++
          // Amendment 4: Bounce-guard notification is try/catch and fire-and-forget
          // (failure never blocks pause or fails cron).
          try {
            notifyMobileOperatorsBounceGuard({
              campaignId: campaign.id,
              campaignName: campaign.name,
              bounceRate: bounceRatePercent,
              reason: trippedReason,
            }).catch((err) => {
              console.error('[BounceGuard Notification] Background dispatch failed:', err)
            })
          } catch (err) {
            console.error('[BounceGuard Notification] Dispatch error:', err)
          }
        } else {
          console.error(
            `[BounceGuard] Circuit breaker tripped but failed to pause campaign ${campaign.id}`
          )
          actionTaken = 'pause_failed'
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
    console.error('[BounceGuard] Campaign data communication error:', msg)

    return NextResponse.json({ ok: false, error: msg, checkedAt: new Date().toISOString() }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const maxBounce = url.searchParams.get('maxBounceRatePercent')
  const maxComplaint = url.searchParams.get('maxComplaintRatePercent')
  const rawMock = url.searchParams.get('mock')

  const options: BounceGuardRequestBody = {
    domain: url.searchParams.get('domain') || undefined,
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
