import 'server-only'

import { NextRequest, NextResponse } from 'next/server'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { Role, SessionUser } from '@/lib/contracts'
import { getSupabaseConfig, SupabaseServerConfig } from '@/lib/server/secrets'

// ============================================================================
// 1. Cookie Configuration & Constants
// ============================================================================

export const AUTH_COOKIE_NAME = 'sb-access-token'
export const REFRESH_COOKIE_NAME = 'sb-refresh-token'

export interface CookieOptions {
  httpOnly: boolean
  secure: boolean
  sameSite: 'lax' | 'strict' | 'none'
  path: string
  maxAge?: number
  expires?: Date
}

export const DEFAULT_AUTH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
}

// Fallback mock admin/operator user for development and test environments
export const DEV_MOCK_USER: SessionUser = {
  id: 'dev-user',
  email: 'dev@gateways.global',
  role: 'admin',
  metadata: {
    source: 'development-mock-fallback',
  },
  createdAt: new Date().toISOString(),
}

// ============================================================================
// 2. Role Hierarchy & RBAC Permissions
// ============================================================================

export const ROLE_HIERARCHY: Record<Role, number> = {
  viewer: 1,
  operator: 2,
  admin: 3,
}

/**
 * Checks whether userRole meets or exceeds the requiredRole according to the hierarchy:
 * 'admin' > 'operator' > 'viewer'
 */
export function hasRolePermission(userRole: Role, requiredRole: Role): boolean {
  const userRank = ROLE_HIERARCHY[userRole] ?? 0
  const requiredRank = ROLE_HIERARCHY[requiredRole] ?? 99
  return userRank >= requiredRank
}

/**
 * Normalizes an arbitrary role string to a valid Role type ('admin' | 'operator' | 'viewer').
 * Defaults to 'viewer' if unrecognized.
 */
export function parseRole(roleVal: unknown): Role {
  if (typeof roleVal === 'string') {
    const normalized = roleVal.toLowerCase().trim()
    if (normalized === 'admin') return 'admin'
    if (normalized === 'operator') return 'operator'
    if (normalized === 'viewer') return 'viewer'
  }
  return 'viewer'
}

// ============================================================================
// 3. Supabase Client & Config Helpers
// ============================================================================

/**
 * Safely attempts to retrieve Supabase server configuration from @/lib/server/secrets.
 * Returns null if required credentials are not configured in process.env.
 */
export function getSafeSupabaseConfig(): SupabaseServerConfig | null {
  try {
    return getSupabaseConfig()
  } catch {
    return null
  }
}

let _supabaseAdminInstance: SupabaseClient | null = null

/**
 * Returns a singleton Supabase administrative client using the service role key.
 * Returns null if Supabase secrets are not configured.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const config = getSafeSupabaseConfig()
  if (!config) return null

  if (!_supabaseAdminInstance) {
    _supabaseAdminInstance = createClient(config.url, config.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  }
  return _supabaseAdminInstance
}

/**
 * Returns a Supabase client scoped with a specific user token or anon key.
 */
export function getSupabaseUserClient(accessToken?: string): SupabaseClient | null {
  const config = getSafeSupabaseConfig()
  if (!config) return null

  const key = config.anonKey || config.serviceRoleKey
  return createClient(config.url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: accessToken
      ? {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      : undefined,
  })
}

// ============================================================================
// 4. Supabase Auth Cookie Session Helpers
// ============================================================================

/**
 * Sets Supabase auth session cookies with secure HttpOnly and SameSite flags.
 * HttpOnly: true, Secure: process.env.NODE_ENV === 'production', SameSite: 'lax', path: '/'
 */
export function setAuthCookies(
  res: NextResponse,
  tokens: {
    accessToken: string
    refreshToken?: string
    maxAge?: number
  }
): void {
  const maxAge = tokens.maxAge ?? 60 * 60 * 24 * 7 // Default 7 days
  res.cookies.set(AUTH_COOKIE_NAME, tokens.accessToken, {
    ...DEFAULT_AUTH_COOKIE_OPTIONS,
    maxAge,
  })

  if (tokens.refreshToken) {
    res.cookies.set(REFRESH_COOKIE_NAME, tokens.refreshToken, {
      ...DEFAULT_AUTH_COOKIE_OPTIONS,
      maxAge: maxAge * 4, // 28 days for refresh token
    })
  }
}

/**
 * Clears Supabase auth session cookies by expiring them immediately.
 */
export function clearAuthCookies(res: NextResponse): void {
  res.cookies.set(AUTH_COOKIE_NAME, '', {
    ...DEFAULT_AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  })
  res.cookies.set(REFRESH_COOKIE_NAME, '', {
    ...DEFAULT_AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  })
}

/**
 * Helper to parse a cookie header string into key-value pairs.
 */
function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {}
  const cookies: Record<string, string> = {}
  const items = cookieHeader.split(';')
  for (const item of items) {
    const idx = item.indexOf('=')
    if (idx !== -1) {
      const key = item.slice(0, idx).trim()
      const val = item.slice(idx + 1).trim()
      cookies[key] = decodeURIComponent(val)
    }
  }
  return cookies
}

/**
 * Extracts the raw JWT access token from request cookies or Authorization header.
 */
export function extractTokenFromRequest(req: Request | NextRequest): string | null {
  // 1. Check Authorization header: Bearer <token>
  const authHeader = req.headers.get('authorization')
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return token
  }

  // 2. Check NextRequest cookies object if available
  if ('cookies' in req && typeof (req as NextRequest).cookies?.get === 'function') {
    const nextCookie = (req as NextRequest).cookies.get(AUTH_COOKIE_NAME)?.value
    if (nextCookie) return nextCookie

    // Also check standard Supabase auth cookie or chunked cookies
    const allCookies = (req as NextRequest).cookies.getAll()
    for (const cookie of allCookies) {
      if (cookie.name === 'supabase-auth-token' && cookie.value) {
        return cookie.value
      }
      if (cookie.name.startsWith('sb-') && cookie.name.includes('-auth-token') && cookie.value) {
        try {
          const parsed = JSON.parse(cookie.value)
          if (Array.isArray(parsed) && parsed[0]) return parsed[0]
          if (parsed.access_token) return parsed.access_token
        } catch {
          return cookie.value
        }
      }
    }
  }

  // 3. Fall back to parsing the raw Cookie header
  const rawCookieHeader = req.headers.get('cookie')
  if (rawCookieHeader) {
    const parsed = parseCookieHeader(rawCookieHeader)
    if (parsed[AUTH_COOKIE_NAME]) {
      return parsed[AUTH_COOKIE_NAME]
    }
    if (parsed['supabase-auth-token']) {
      return parsed['supabase-auth-token']
    }
    for (const [name, val] of Object.entries(parsed)) {
      if (name.startsWith('sb-') && name.includes('-auth-token') && val) {
        try {
          const jsonVal = JSON.parse(val)
          if (Array.isArray(jsonVal) && jsonVal[0]) return jsonVal[0]
          if (jsonVal.access_token) return jsonVal.access_token
        } catch {
          return val
        }
      }
    }
  }

  return null
}

// ============================================================================
// 5. Session User & RBAC Guard
// ============================================================================

/**
 * Retrieves the current authenticated SessionUser from the request.
 * Returns null if not authenticated.
 *
 * In development mode (process.env.NODE_ENV === 'development'), if no Supabase credentials
 * or session cookie is provided, returns a fallback mock admin user.
 */
export async function getSessionUser(req: Request | NextRequest): Promise<SessionUser | null> {
  // 1. Allow explicit header override for automated tests in non-production
  if (process.env.NODE_ENV !== 'production') {
    const testRole = req.headers.get('x-test-role') as Role | null
    if (testRole && (testRole === 'admin' || testRole === 'operator' || testRole === 'viewer')) {
      return {
        id: req.headers.get('x-test-user-id') || 'test-user',
        email: req.headers.get('x-test-email') || `${testRole}@gateways.global`,
        role: testRole,
        metadata: { source: 'test-header-override' },
      }
    }
  }

  // 2. Extract access token
  const token = extractTokenFromRequest(req)

  // 3. Verify token with Supabase client if configured
  const supabase = getSupabaseAdminClient()
  if (supabase && token) {
    try {
      const { data, error } = await supabase.auth.getUser(token)
      if (!error && data?.user) {
        const rawRole =
          data.user.app_metadata?.role ||
          data.user.user_metadata?.role ||
          (data.user.role === 'admin' ? 'admin' : undefined)

        const role = parseRole(rawRole)

        return {
          id: data.user.id,
          email: data.user.email ?? '',
          role,
          metadata: { ...data.user.user_metadata, ...data.user.app_metadata },
          createdAt: data.user.created_at,
        }
      }
    } catch {
      // Supabase verification failed or threw
    }
  }

  // 4. In development mode, if no Supabase credentials or session cookie is provided,
  // provide fallback mock admin/operator user so local dev and tests don't crash unexpectedly
  if (process.env.NODE_ENV === 'development') {
    if (!token || !supabase) {
      return DEV_MOCK_USER
    }
  }

  return null
}

/**
 * Route handler in-body RBAC guard.
 *
 * Role hierarchy: 'admin' > 'operator' > 'viewer'
 * - If requiredRole is 'viewer', 'viewer', 'operator', and 'admin' are accepted.
 * - If requiredRole is 'operator', 'operator' and 'admin' are accepted.
 * - If requiredRole is 'admin', only 'admin' is accepted.
 *
 * Return structure:
 * Promise<{ user: SessionUser; errorResponse: null } | { user: null; errorResponse: NextResponse }>
 */
export async function requireRole(
  req: Request | NextRequest,
  requiredRole: Role
): Promise<
  | { user: SessionUser; errorResponse: null }
  | { user: null; errorResponse: NextResponse }
> {
  const user = await getSessionUser(req)

  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    }
  }

  if (!hasRolePermission(user.role, requiredRole)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          error: 'Forbidden: Insufficient role permissions',
          code: 'FORBIDDEN',
          requiredRole,
        },
        { status: 403 }
      ),
    }
  }

  return { user, errorResponse: null }
}
