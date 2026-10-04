import { NextRequest, NextResponse } from 'next/server'
import { BridgeUnavailableError, buildAgentOverview, verifyBridgeToken } from '@/lib/server/agent-bridge'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Read-only Conduit snapshot for OpenDots (Bearer CONDUIT_AGENT_BRIDGE_TOKEN). */
export async function GET(req: NextRequest) {
  if (!verifyBridgeToken(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return NextResponse.json(await buildAgentOverview())
  } catch (err) {
    const unavailable = err instanceof BridgeUnavailableError
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: unavailable ? 503 : 500 }
    )
  }
}
