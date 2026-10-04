import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { agentRateLimit } from '@/lib/server/agent-bridge'
import { findOpenDotsRoute, forwardToOpenDots, type OpenDotsMethod } from '@/lib/server/opendots-proxy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 360

type Context = RouteContext<'/api/agents/opendots/[...path]'>

/**
 * Operator gateway to OpenDots. Only the routes listed in
 * src/lib/server/opendots-proxy.ts are reachable, each with its least role;
 * everything else is 404.
 */
async function handle(method: OpenDotsMethod, req: NextRequest, { params }: Context) {
  const routePath = (await params).path.join('/')
  const route = findOpenDotsRoute(method, routePath)
  const auth = await requireRole(req, route?.role ?? 'operator')
  if (auth.errorResponse) return auth.errorResponse
  if (!route) {
    return NextResponse.json({ error: 'This OpenDots endpoint is not exposed through Conduit.' }, { status: 404 })
  }
  if (method === 'GET') return forwardToOpenDots(method, routePath)

  // Model runs (a chat turn or "run now") share the prompt limit; edits have their own.
  const runsModel = routePath === 'conduit/turn' || routePath.endsWith('/actions')
  const limited = agentRateLimit(runsModel ? 'turn' : 'config', auth.user.id)
  if (limited) return limited

  let body: unknown
  if (method !== 'DELETE') {
    body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Send a JSON body.' }, { status: 400 })
    }
  }
  const response = await forwardToOpenDots(method, routePath, body)
  console.info(`[agents] ${auth.user.email || auth.user.id} ${method} opendots/${routePath} -> ${response.status}`)
  return response
}

export const GET = (req: NextRequest, ctx: Context) => handle('GET', req, ctx)
export const POST = (req: NextRequest, ctx: Context) => handle('POST', req, ctx)
export const PUT = (req: NextRequest, ctx: Context) => handle('PUT', req, ctx)
export const PATCH = (req: NextRequest, ctx: Context) => handle('PATCH', req, ctx)
export const DELETE = (req: NextRequest, ctx: Context) => handle('DELETE', req, ctx)
