import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { redistributeMailboxPool } from '@/lib/server/blast-worker'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Adds mailboxes to a running campaign's sending pool and divides every
 * still-pending recipient across them. Sending itself is picked up by the
 * normal dispatch/resume path — this endpoint only reassigns the queue.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId : ''
  const mailboxes = Array.isArray(body.mailboxes)
    ? body.mailboxes.filter((m: unknown): m is string => typeof m === 'string' && m.includes('@'))
    : []

  if (!campaignId) {
    return NextResponse.json({ ok: false, error: 'campaignId is required' }, { status: 400 })
  }
  if (mailboxes.length === 0) {
    return NextResponse.json({ ok: false, error: 'At least one mailbox is required' }, { status: 400 })
  }

  const result = await redistributeMailboxPool(campaignId, mailboxes)
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: 'Failed to update the mailbox pool' }, { status: 500 })
  }

  return NextResponse.json({ ...result, ok: true })
}
