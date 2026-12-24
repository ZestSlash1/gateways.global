import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { scanForBounces } from '@/lib/server/bounce-scanner'
import { recordAutomationRun, withAutomationLock } from '@/lib/server/automation-runs'
import { scanForReplies, type ReplyScanResult } from '@/lib/server/reply-scanner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Same auth pattern as /api/cron/bounce-guard: a shared cron secret for
 * unattended scheduling, or an authenticated operator/admin session for
 * manual triggering from the dashboard.
 */
async function verifyCronAuth(req: NextRequest): Promise<{ authorized: boolean; response?: NextResponse }> {
  const cronSecret =
    process.env.CRON_SECRET?.trim() ||
    process.env.CRON_API_KEY?.trim() ||
    process.env.BOUNCE_GUARD_SECRET?.trim()

  const authHeader = req.headers.get('authorization')?.trim()
  const customHeader = req.headers.get('x-cron-secret')?.trim()
  const url = new URL(req.url)
  const querySecret = url.searchParams.get('secret')?.trim() || url.searchParams.get('cron_secret')?.trim()

  if (cronSecret) {
    if (authHeader === `Bearer ${cronSecret}` || customHeader === cronSecret || querySecret === cronSecret) {
      return { authorized: true }
    }
  }

  try {
    const auth = await requireRole(req, 'operator')
    if (!auth.errorResponse) return { authorized: true }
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

async function handle(req: NextRequest): Promise<NextResponse> {
  const auth = await verifyCronAuth(req)
  if (!auth.authorized && auth.response) return auth.response

  const url = new URL(req.url)
  const domain = url.searchParams.get('domain') || 'gateways.global'
  return withAutomationLock('process-bounces', () => scan(domain))
}

async function scan(domain: string) {
  try {
    // Bounces first: that pass marks the bounce notices read, and the reply
    // pass then only looks at mail from people we actually emailed.
    const result = await scanForBounces(domain)
    let replies: ReplyScanResult | { error: string }
    try {
      replies = await scanForReplies()
    } catch (err) {
      replies = { error: err instanceof Error ? err.message : String(err) }
      console.error('[process-bounces] Reply scan failed:', replies.error)
    }
    const replyErrors = 'error' in replies ? 1 : replies.errors.length
    const failed = result.errors.length > 0 || replyErrors > 0
    await recordAutomationRun('process-bounces', 'Bounce scanner', failed ? 'failed' : 'ok', {
      domain,
      mailboxesScanned: result.mailboxesScanned.length,
      messagesSeen: result.messagesSeen,
      hardBounces: result.hardBounces.length,
      blockBounces: result.blockBounces.length,
      dmarcReportsStored: result.dmarcReportsStored,
      errors: result.errors.length,
      replyErrors,
    }).catch((err) => console.error('[process-bounces] Failed to record automation run:', err))

    return NextResponse.json({ checkedAt: new Date().toISOString(), domain, ...result, replies })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await recordAutomationRun('process-bounces', 'Bounce scanner', 'failed', { domain, errors: 1 })
      .catch(() => console.error('[process-bounces] Failed to record scan failure'))
    console.error('[process-bounces] Scan failed:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  return handle(req)
}

export async function POST(req: NextRequest) {
  return handle(req)
}
