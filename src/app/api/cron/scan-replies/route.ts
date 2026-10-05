import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { scanForReplies } from '@/lib/server/reply-scanner'
import { notifyTelegramLeadReply } from '@/lib/server/fleet-reply-alerts'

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
  const querySecret = url.searchParams.get('secret')?.trim() || url.searchParams.get('cron_secret')?.trim()

  if (cronSecret) {
    if (authHeader === `Bearer ${cronSecret}` || customHeader === cronSecret || querySecret === cronSecret) {
      return { authorized: true }
    }
  }

  try {
    const auth = await requireRole(req, 'operator')
    if (!auth.errorResponse) {
      return { authorized: true }
    }
  } catch {
    // Non-fatal if session check fails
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

  try {
    const result = await scanForReplies()
    const notified = []
    for (const reply of result.replies || []) {
      if (reply.kind === 'human') {
        const alertRes = await notifyTelegramLeadReply({
          mailbox: reply.mailbox,
          from: reply.from,
          subject: 'Inbound prospect response',
          snippet: 'Interested response detected in inbox.',
          campaignId: reply.campaignId,
        })
        notified.push({ ...reply, alerted: alertRes.alerted })
      }
    }

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      result,
      notified,
    })
  } catch (err) {
    console.error('[scan-replies] Error during reply scan:', err)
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
