import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import { forwardToOpenDots } from '@/lib/server/opendots-proxy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 360

/**
 * Operator gateway to OpenDots. Only the routes allowlisted in
 * src/lib/server/opendots-proxy.ts are reachable; everything else is 404.
 */
export async function GET(req: NextRequest, { params }: RouteContext<'/api/agents/opendots/[...path]'>) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  const { path } = await params
  return forwardToOpenDots('GET', path.join('/'))
}

export async function POST(req: NextRequest, { params }: RouteContext<'/api/agents/opendots/[...path]'>) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const rateLimit = await enforceRateLimit(req, 'agent_turn', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Send a JSON body.' }, { status: 400 })
  }
  const { path } = await params
  const response = await forwardToOpenDots('POST', path.join('/'), body)
  console.info(`[agents] ${auth.user.email || auth.user.id} POST opendots/${path.join('/')} -> ${response.status}`)
  return response
}
