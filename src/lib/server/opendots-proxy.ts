import 'server-only'

/**
 * Conduit -> OpenDots gateway. Operators reach an explicit subset of the
 * OpenDots API through /api/agents/opendots/*; Conduit adds OPENDOTS_OWNER_TOKEN
 * server-side so the browser never sees it.
 *
 * Each route names the least role that may call it: operators read, chat with
 * Dots, and run automations; admins also create and edit Dots, Spaces,
 * automations' schedules, and workspace settings. Still not proxied, on purpose:
 * computer start/stop/takeover/actions, voice calls, raw conversations, and the
 * AG-UI runtime. Use the OpenDots UI (over the SSH tunnel) for those.
 */

export type OpenDotsMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type OpenDotsRole = 'operator' | 'admin'

export interface OpenDotsRoute {
  method: OpenDotsMethod
  pattern: RegExp
  role: OpenDotsRole
  timeoutMs?: number
}

const ID = '[A-Za-z0-9_-]{1,128}'
const DEFAULT_TIMEOUT_MS = 15_000
const TURN_TIMEOUT_MS = 5.5 * 60_000
const path = (source: string) => new RegExp(`^${source}$`)

const ROUTES: OpenDotsRoute[] = [
  // Read
  { method: 'GET', pattern: path('state'), role: 'operator' },
  { method: 'GET', pattern: path('workspace'), role: 'operator' },
  { method: 'GET', pattern: path(`spaces/${ID}/pages`), role: 'operator' },
  { method: 'GET', pattern: path(`spaces/${ID}/pages/${ID}`), role: 'operator' },
  { method: 'GET', pattern: path(`dots/${ID}/computer`), role: 'operator' },
  { method: 'GET', pattern: path('conduit/models'), role: 'operator' },
  { method: 'GET', pattern: path('conduit/dot-models'), role: 'operator' },
  { method: 'GET', pattern: path('conduit/automations'), role: 'operator' },
  { method: 'GET', pattern: path(`tasks/${ID}`), role: 'operator' },
  // Work with Dots
  { method: 'POST', pattern: path('conduit/turn'), role: 'operator', timeoutMs: TURN_TIMEOUT_MS },
  { method: 'POST', pattern: path(`tasks/${ID}/actions`), role: 'operator' },
  // Configure Dots and the workspace
  { method: 'POST', pattern: path('dots'), role: 'admin' },
  { method: 'PUT', pattern: path(`dots/${ID}`), role: 'admin' },
  { method: 'PUT', pattern: path(`conduit/dots/${ID}/model`), role: 'admin' },
  { method: 'PATCH', pattern: path(`dots/${ID}/computer/permissions`), role: 'admin' },
  { method: 'POST', pattern: path('spaces'), role: 'admin' },
  // Creating an automation opens an Intelligence conversation; give it time.
  { method: 'POST', pattern: path('conduit/automations'), role: 'admin', timeoutMs: 60_000 },
  { method: 'PUT', pattern: path(`tasks/${ID}/schedule`), role: 'admin' },
  { method: 'PATCH', pattern: path('settings'), role: 'admin' },
  { method: 'POST', pattern: path('memories'), role: 'admin' },
  { method: 'PUT', pattern: path(`memories/${ID}`), role: 'admin' },
  { method: 'DELETE', pattern: path(`memories/${ID}`), role: 'admin' },
]

export function findOpenDotsRoute(method: string, routePath: string): OpenDotsRoute | undefined {
  return ROUTES.find((route) => route.method === method && route.pattern.test(routePath))
}

export function isAllowedOpenDotsRoute(method: string, routePath: string): boolean {
  return !!findOpenDotsRoute(method, routePath)
}

export function getOpenDotsConfig(): { url: string; token: string } | null {
  const url = process.env.OPENDOTS_URL?.trim()
  const token = process.env.OPENDOTS_OWNER_TOKEN?.trim()
  if (!url || !token) return null
  return { url: url.replace(/\/+$/, ''), token }
}

/**
 * Forwards an allowlisted request. Origin/cookie headers are not copied, so
 * OpenDots sees a same-origin server call authenticated only by the owner token.
 */
export async function forwardToOpenDots(
  method: OpenDotsMethod,
  routePath: string,
  body?: unknown
): Promise<Response> {
  const config = getOpenDotsConfig()
  if (!config) {
    return Response.json(
      { error: 'OpenDots is not configured: set OPENDOTS_URL and OPENDOTS_OWNER_TOKEN.' },
      { status: 503 }
    )
  }
  const route = findOpenDotsRoute(method, routePath)
  if (!route) {
    return Response.json({ error: 'This OpenDots endpoint is not exposed through Conduit.' }, { status: 404 })
  }
  const hasBody = method !== 'GET' && method !== 'DELETE'

  try {
    const upstream = await fetch(`${config.url}/api/${routePath}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      },
      body: hasBody ? JSON.stringify(body ?? {}) : undefined,
      signal: AbortSignal.timeout(route.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      redirect: 'error',
      cache: 'no-store',
    })
    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError'
    return Response.json(
      { error: timedOut ? 'OpenDots did not respond in time.' : 'OpenDots is unreachable.' },
      { status: timedOut ? 504 : 502 }
    )
  }
}
