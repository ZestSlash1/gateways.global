import { NextRequest, NextResponse } from 'next/server'
import { extractRoleFromRequest } from '@/lib/auth-token'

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
  // OpenDots machine calls; the routes verify CONDUIT_AGENT_BRIDGE_TOKEN themselves.
  '/api/agent-bridge/',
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

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // 1. Allow explicit allowlisted routes through immediately
  if (isAllowlisted(pathname)) {
    return NextResponse.next()
  }

  // 2. Check authentication state
  const authenticated = isUserAuthenticated(request)

  if (!authenticated) {
    // For unauthenticated API requests outside the allowlist, return 401 JSON
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {
          error: 'Unauthorized',
          code: 'UNAUTHORIZED',
          message: 'Authentication required for this endpoint.',
        },
        { status: 401 }
      )
    }

    // For unauthenticated dashboard page requests, redirect to /login
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirect', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // 3. Enforce role-based route gating
  const role = extractRoleFromRequest(request)

  if (role === 'viewer') {
    if (!isViewerAllowed(pathname)) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json(
          {
            error: 'Forbidden: Insufficient role permissions',
            code: 'FORBIDDEN',
            requiredRole: 'operator',
          },
          { status: 403 }
        )
      }
      return NextResponse.redirect(new URL('/visitor', request.url))
    }
  }

  // admin and operator are unaffected — full access as today
  return NextResponse.next()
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
