import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/app/api/_lib/rate-limit'
import {
  BridgeUnavailableError,
  createProposal,
  listProposals,
  proposalInputSchema,
  verifyBridgeToken,
} from '@/lib/server/agent-bridge'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function failure(err: unknown) {
  const unavailable = err instanceof BridgeUnavailableError
  return NextResponse.json(
    { error: err instanceof Error ? err.message : String(err) },
    { status: unavailable ? 503 : 500 }
  )
}

/** A Dot checks the outcome of its own proposals. */
export async function GET(req: NextRequest) {
  if (!verifyBridgeToken(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dotId = new URL(req.url).searchParams.get('dotId')?.trim()
  if (!dotId) {
    return NextResponse.json({ error: 'dotId is required.' }, { status: 400 })
  }
  try {
    const proposals = await listProposals({ dotId, limit: 25 })
    return NextResponse.json({
      proposals: proposals.map((p) => ({
        id: p.id,
        action: p.payload,
        status: p.status,
        result: p.result,
        createdAt: p.created_at,
        decidedAt: p.decided_at,
      })),
    })
  } catch (err) {
    return failure(err)
  }
}

/** A Dot queues an action for operator approval. Never executes anything. */
export async function POST(req: NextRequest) {
  if (!verifyBridgeToken(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const parsed = proposalInputSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Not an allowed proposal. Allowed actions: campaign_pause, suppression_add, recommendation.', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const limit = await checkRateLimit('agent_proposal', parsed.data.dotId)
  if (limit.errorResponse) return limit.errorResponse

  try {
    const proposal = await createProposal(parsed.data)
    return NextResponse.json(
      {
        id: proposal.id,
        status: proposal.status,
        message: 'Queued for operator approval in Conduit. Nothing has changed yet.',
      },
      { status: 201 }
    )
  } catch (err) {
    return failure(err)
  }
}
