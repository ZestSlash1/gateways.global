import 'server-only'

/**
 * Conduit -> OpenDots gateway. Operators reach a small, explicit subset of the
 * OpenDots API through /api/agents/opendots/*; Conduit adds OPENDOTS_OWNER_TOKEN
 * server-side so the browser never sees it. Dot permissions, computer control
 * and settings are deliberately not proxied: change those in the OpenDots UI.
 */

const SEGMENT = '[A-Za-z0-9_-]{1,128}'

const ALLOWED_ROUTES: Array<{ method: 'GET' | 'POST'; pattern: RegExp }> = [
  { method: 'GET', pattern: /^state$/ },
  { method: 'GET', pattern: /^workspace$/ },
  { method: 'GET', pattern: new RegExp(`^spaces/${SEGMENT}/pages$`) },
  { method: 'GET', pattern: new RegExp(`^spaces/${SEGMENT}/pages/${SEGMENT}$`) },
  { method: 'GET', pattern: new RegExp(`^dots/${SEGMENT}/computer$`) },
  { method: 'POST', pattern: /^conduit\/turn$/ },
]

const DEFAULT_TIMEOUT_MS = 15_000
const TURN_TIMEOUT_MS = 5.5 * 60_000

export function isAllowedOpenDotsRoute(method: string, path: string): boolean {
  return ALLOWED_ROUTES.some((route) => route.method === method && route.pattern.test(path))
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
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
): Promise<Response> {
  const config = getOpenDotsConfig()
  if (!config) {
    return Response.json(
      { error: 'OpenDots is not configured: set OPENDOTS_URL and OPENDOTS_OWNER_TOKEN.' },
      { status: 503 }
    )
  }
  if (!isAllowedOpenDotsRoute(method, path)) {
    return Response.json({ error: 'This OpenDots endpoint is not exposed through Conduit.' }, { status: 404 })
  }

  try {
    const upstream = await fetch(`${config.url}/api/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: 'application/json',
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      signal: AbortSignal.timeout(path === 'conduit/turn' ? TURN_TIMEOUT_MS : DEFAULT_TIMEOUT_MS),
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
