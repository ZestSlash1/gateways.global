import { NextRequest, NextResponse } from 'next/server'
import {
  AUTH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  decodeJwtPayload,
  extractRoleFromRequest,
} from '@/lib/auth-token'

/**
 * Next.js Edge / Perimeter Authentication & Routing Middleware.
 *
 * Enforces explicit access control allowlists and guards protected dashboard pages
 * and private API endpoints before route rendering or handler execution.
 */

// Routes a 'viewer' role may access. Everything else redirects to /visitor.
const VIEWER_ALLOWED_PATHS = new Set(['/visitor'])
const VIEWER_ALLOWED_PREFIXES = ['/visitor/', '/api/visitor/']

function isViewerAllowed(pathname: string): boolean {
  if (VIEWER_ALLOWED_PATHS.has(pathname)) {
    return true
  }
  for (const prefix of VIEWER_ALLOWED_PREFIXES) {
    if (pathname.startsWith(prefix)) {
      return true
    }
  }
  return false
}

// Explicit allowlist paths and prefixes
const ALLOWED_EXACT_PATHS = new Set([
  '/confirm-address',
  '/api/mailbox-confirmation',
  '/login',
  '/callback',
  '/auth/callback',
  '/session',
  '/api/unsubscribe',
  '/api/track/open',
  '/api/track/click',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icon.png',
  '/apple-icon.png',
  // Caddy's on-demand TLS check; answers only "is this a registered sending domain's link host".
  '/api/link-hosts/allowed',
])

const ALLOWED_PREFIXES = [
  '/login/',
  '/callback/',
  '/auth/',
  '/(auth)/',
  '/api/unsubscribe/',
  '/api/track/',
  '/api/webhooks/',
  '/api/cron/',
  '/_next/',
  '/public/',
]

/**
 * Checks whether the incoming pathname is part of the explicit allowlist.
 */
function isAllowlisted(pathname: string): boolean {
  if (ALLOWED_EXACT_PATHS.has(pathname)) {
    return true
  }

  for (const prefix of ALLOWED_PREFIXES) {
    if (pathname.startsWith(prefix)) {
      return true
    }
  }

  // Allow static assets with typical extensions (svg, png, jpg, css, js, fonts)
  if (/\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|eot)$/i.test(pathname)) {
    return true
  }

  return false
}

/**
 * Determines if a request contains valid auth credentials or qualifies for dev fallback.
 */
function isUserAuthenticated(req: NextRequest): boolean {
  // 1. Check for standard Supabase / custom session cookies
  const hasAccessToken = Boolean(req.cookies.get('sb-access-token')?.value)
  const hasRefreshToken = Boolean(req.cookies.get('sb-refresh-token')?.value)
  const hasSupabaseAuthToken = Boolean(req.cookies.get('supabase-auth-token')?.value)

  if (hasAccessToken || hasRefreshToken || hasSupabaseAuthToken) {
    return true
  }

  // Check for any chunked or project-specific Supabase cookies (sb-*-auth-token)
  const allCookies = req.cookies.getAll()
  const hasChunkedSupabaseCookie = allCookies.some(
    (c) => c.name.startsWith('sb-') && c.name.includes('-auth-token') && Boolean(c.value)
  )
  if (hasChunkedSupabaseCookie) {
    return true
  }

  // 2. Check Authorization header: Bearer <token>
  const authHeader = req.headers.get('authorization')
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return true
  }

  // Check x-cron-secret header against configured secrets
  const cronSecret = process.env.CRON_SECRET || process.env.CRON_API_KEY
  const requestCronSecret = req.headers.get('x-cron-secret')
  if (cronSecret && requestCronSecret && requestCronSecret === cronSecret) {
    return true
  }

  // 3. Automated test header override in non-production
  if (process.env.NODE_ENV !== 'production' && req.headers.get('x-test-role')) {
    return true
  }

  // 4. Development fallback mode:
  // If in development mode and Supabase credentials are not configured,
  // allow requests through using the fallback mock admin user.
  if (process.env.NODE_ENV === 'development') {
    const hasSupabaseConfig = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)
    )
    if (!hasSupabaseConfig) {
      return true
    }
  }

  return false
}

// Renew the access token this long before it expires, so a request never
// reaches a route handler with a token that dies mid-flight.
const REFRESH_LEEWAY_SECONDS = 60

type RefreshOutcome =
  | { kind: 'renewed'; accessToken: string; refreshToken: string; expiresIn: number }
  // Supabase rejected the refresh token: the session is over.
  | { kind: 'rejected' }
  // Supabase unreachable or not configured: leave the cookies as they are.
  | { kind: 'unavailable' }

// Requests that arrive together after expiry (a page load fires several API
// calls) share one refresh, so Supabase never sees the same refresh token
// used twice.
const refreshesInFlight = new Map<string, Promise<RefreshOutcome>>()

function accessTokenNeedsRefresh(accessToken: string | undefined): boolean {
  if (!accessToken) return true
  const exp = decodeJwtPayload(accessToken)?.exp
  // Not a JWT this can judge (e.g. the dev mock token): leave it alone.
  if (typeof exp !== 'number') return false
  return exp - Date.now() / 1000 < REFRESH_LEEWAY_SECONDS
}

async function refreshSupabaseSession(refreshToken: string): Promise<RefreshOutcome> {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim()
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY)?.trim()
  if (!url || !anonKey) return { kind: 'unavailable' }

  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(5000),
    })
    if (res.status === 400 || res.status === 401 || res.status === 403) return { kind: 'rejected' }
    if (!res.ok) return { kind: 'unavailable' }
    const data = await res.json()
    if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') {
      return { kind: 'unavailable' }
    }
    return {
      kind: 'renewed',
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: typeof data.expires_in === 'number' ? data.expires_in : 3600,
    }
  } catch {
    return { kind: 'unavailable' }
  }
}

function refreshOnce(refreshToken: string): Promise<RefreshOutcome> {
  const existing = refreshesInFlight.get(refreshToken)
  if (existing) return existing
  const pending = refreshSupabaseSession(refreshToken)
  refreshesInFlight.set(refreshToken, pending)
  // Kept briefly after settling so stragglers holding the old cookie reuse
  // the result instead of presenting an already-rotated token.
  pending.finally(() => {
    const timer = setTimeout(() => refreshesInFlight.delete(refreshToken), 30_000)
    ;(timer as { unref?: () => void }).unref?.()
  })
  return pending
}

/**
 * The login page stores the access token in a cookie that expires with the
 * token (1 hour), and nothing renewed it -- so an hour after signing in every
 * API call came back 403 (only the refresh cookie was left, which reads as
 * the 'viewer' role). This swaps the refresh cookie for a new token pair,
 * updates the request so the route handler sees the new token, and returns
 * the response cookies to set.
 */
async function renewSession(request: NextRequest): Promise<RefreshOutcome | null> {
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value
  if (!refreshToken) return null
  if (!accessTokenNeedsRefresh(request.cookies.get(AUTH_COOKIE_NAME)?.value)) return null

  const outcome = await refreshOnce(refreshToken)
  if (outcome.kind === 'renewed') {
    request.cookies.set(AUTH_COOKIE_NAME, outcome.accessToken)
    request.cookies.set(REFRESH_COOKIE_NAME, outcome.refreshToken)
  } else if (outcome.kind === 'rejected') {
    request.cookies.delete(AUTH_COOKIE_NAME)
    request.cookies.delete(REFRESH_COOKIE_NAME)
  }
  return outcome
}

// Same attributes and lifetimes as setAuthCookies in lib/server/auth.ts.
function applySessionCookies(res: NextResponse, outcome: RefreshOutcome | null): NextResponse {
  if (!outcome || outcome.kind === 'unavailable') return res
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  }
  if (outcome.kind === 'renewed') {
    res.cookies.set(AUTH_COOKIE_NAME, outcome.accessToken, { ...options, maxAge: outcome.expiresIn })
    res.cookies.set(REFRESH_COOKIE_NAME, outcome.refreshToken, { ...options, maxAge: outcome.expiresIn * 4 })
  } else {
    res.cookies.set(AUTH_COOKIE_NAME, '', { ...options, maxAge: 0 })
    res.cookies.set(REFRESH_COOKIE_NAME, '', { ...options, maxAge: 0 })
  }
  return res
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // 1. Allow explicit allowlisted routes through immediately
  if (isAllowlisted(pathname)) {
    return NextResponse.next()
  }

  const session = await renewSession(request)
  const respond = (res: NextResponse) => applySessionCookies(res, session)

  // 2. Check authentication state
  const authenticated = isUserAuthenticated(request)

  if (!authenticated) {
    // For unauthenticated API requests outside the allowlist, return 401 JSON
    if (pathname.startsWith('/api/')) {
      return respond(
        NextResponse.json(
          {
            error: 'Unauthorized',
            code: 'UNAUTHORIZED',
            message: 'Authentication required for this endpoint.',
          },
          { status: 401 }
        )
      )
    }

    // For unauthenticated dashboard page requests, redirect to /login
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirect', pathname)
    return respond(NextResponse.redirect(loginUrl))
  }

  // 3. Enforce role-based route gating
  const role = extractRoleFromRequest(request)

  if (role === 'viewer') {
    if (!isViewerAllowed(pathname)) {
      if (pathname.startsWith('/api/')) {
        return respond(
          NextResponse.json(
            {
              error: 'Forbidden: Insufficient role permissions',
              code: 'FORBIDDEN',
              requiredRole: 'operator',
            },
            { status: 403 }
          )
        )
      }
      return respond(NextResponse.redirect(new URL('/visitor', request.url)))
    }
  }

  // admin and operator are unaffected — full access as today. Passing the
  // (possibly renewed) request headers on lets the route handler see the
  // new access token in this same request.
  return respond(NextResponse.next({ request: { headers: request.headers } }))
}

// Next.js 16 alias support
export const proxy = middleware
export default middleware

export const config = {
  matcher: [
    /*
     * Match all request paths except static files:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - static image and font formats
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff|woff2)$).*)',
  ],
}
