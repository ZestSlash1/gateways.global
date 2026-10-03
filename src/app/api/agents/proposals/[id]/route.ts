import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireRole } from '@/lib/server/auth'
import { BridgeUnavailableError, decideProposal } from '@/lib/server/agent-bridge'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']) }).strict()

/** Operator approves (and thereby executes) or rejects one agent proposal. */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/agents/proposals/[id]'>) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid proposal id.' }, { status: 400 })
  }
  const parsed = decisionSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Send {"decision":"approve"|"reject"}.' }, { status: 400 })
  }

  try {
    const outcome = await decideProposal(id, parsed.data.decision, auth.user.email || auth.user.id)
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error, proposal: outcome.proposal }, { status: outcome.status })
    }
    return NextResponse.json({ ok: true, proposal: outcome.proposal })
  } catch (err) {
    const unavailable = err instanceof BridgeUnavailableError
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: unavailable ? 503 : 500 }
    )
  }
}
