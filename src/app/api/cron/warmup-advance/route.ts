import { NextRequest, NextResponse } from 'next/server'
import { advanceDailyWarmup, stepBackDailyWarmup } from '@/lib/warmup-guard'
import { requireRole } from '@/lib/server/auth'
import { recordAutomationRun, withAutomationLock } from '@/lib/server/automation-runs'
import { advanceSendingDomains } from '@/lib/server/domain-ramp-job'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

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
    process.env.WARMUP_ADVANCE_SECRET?.trim()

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

export async function POST(req: NextRequest) {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) {
    return auth.response
  }

  return withAutomationLock('warmup-advance', () => advancePost(req))
}

async function advancePost(req: NextRequest) {
  const rawBody = await req.json().catch(() => ({}))
  const mailbox = rawBody?.mailbox ? String(rawBody.mailbox).trim() : undefined
  const overrideDate = rawBody?.overrideDate ? String(rawBody.overrideDate).trim() : undefined
  const action = rawBody?.action ? String(rawBody.action).trim().toLowerCase() : 'advance'
  const targetDay =
    rawBody?.targetDay !== undefined && rawBody?.targetDay !== null && !isNaN(Number(rawBody.targetDay))
      ? Number(rawBody.targetDay)
      : undefined

  try {
    if (action === 'step_back' || action === 'rollback') {
      const results = await stepBackDailyWarmup(mailbox, targetDay, overrideDate)
      return NextResponse.json({
        ok: true,
        action: 'step_back',
        timestamp: new Date().toISOString(),
        mailboxesProcessed: results.length,
        results,
      })
    }

    const results = await advanceDailyWarmup(mailbox, overrideDate)
    // Domain caps run last: they set each mailbox's share of its domain's cap.
    const domains = mailbox ? [] : await advanceSendingDomains(overrideDate)
    await recordAutomationRun('warmup-advance', 'Adaptive warmup ramp', 'ok', {
      mailboxesProcessed: results.length,
      domainsProcessed: domains.length,
      action: 'advance',
    }).catch((err) => console.error('[warmup-advance] Failed to record automation run:', err))

    return NextResponse.json({
      ok: true,
      action: 'advance',
      timestamp: new Date().toISOString(),
      mailboxesProcessed: results.length,
      results,
      domains,
    })
  } catch (err) {
    console.error('[warmup-advance] Error during daily warmup advance:', err)
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    )
  }
}

export async function GET(req: NextRequest) {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) {
    return auth.response
  }

  return withAutomationLock('warmup-advance', () => advanceGet(req))
}

async function advanceGet(req: NextRequest) {
  const url = new URL(req.url)
  const mailbox = url.searchParams.get('mailbox') || undefined
  const overrideDate = url.searchParams.get('overrideDate') || undefined
  const action = url.searchParams.get('action')?.trim().toLowerCase() || 'advance'
  const targetDayParam = url.searchParams.get('targetDay')
  const targetDay = targetDayParam && !isNaN(Number(targetDayParam)) ? Number(targetDayParam) : undefined

  try {
    if (action === 'step_back' || action === 'rollback') {
      const results = await stepBackDailyWarmup(mailbox, targetDay, overrideDate)
      return NextResponse.json({
        ok: true,
        action: 'step_back',
        timestamp: new Date().toISOString(),
        mailboxesProcessed: results.length,
        results,
      })
    }

    const results = await advanceDailyWarmup(mailbox, overrideDate)
    // Domain caps run last: they set each mailbox's share of its domain's cap.
    const domains = mailbox ? [] : await advanceSendingDomains(overrideDate)
    await recordAutomationRun('warmup-advance', 'Adaptive warmup ramp', 'ok', {
      mailboxesProcessed: results.length,
      domainsProcessed: domains.length,
      action: 'advance',
    }).catch((err) => console.error('[warmup-advance] Failed to record automation run:', err))

    return NextResponse.json({
      ok: true,
      action: 'advance',
      timestamp: new Date().toISOString(),
      mailboxesProcessed: results.length,
      results,
      domains,
    })
  } catch (err) {
    console.error('[warmup-advance] Error during daily warmup advance:', err)
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    )
  }
}
