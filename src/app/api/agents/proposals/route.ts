import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { BridgeUnavailableError, listProposals, type ProposalStatus } from '@/lib/server/agent-bridge'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STATUSES = new Set<ProposalStatus>(['pending', 'executing', 'executed', 'rejected', 'failed', 'expired'])

/** Approval queue for the /agents dashboard. */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const statusParam = new URL(req.url).searchParams.get('status')
  const status = statusParam && STATUSES.has(statusParam as ProposalStatus)
    ? (statusParam as ProposalStatus)
    : undefined

  try {
    const proposals = await listProposals({ status, limit: 100 })
    return NextResponse.json({ ok: true, proposals })
  } catch (err) {
    const unavailable = err instanceof BridgeUnavailableError
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: unavailable ? 503 : 500 }
    )
  }
}
