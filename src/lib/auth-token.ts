import { NextRequest } from 'next/server'
import { Role } from '@/lib/contracts'

export const AUTH_COOKIE_NAME = 'sb-access-token'
export const REFRESH_COOKIE_NAME = 'sb-refresh-token'
export const DEV_MOCK_TOKEN = 'dev-user-mock-token'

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

/**
 * Safely decodes the payload of a JWT without verifying signature (for Edge middleware).
 */
export function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.')
    if (parts.length < 2) return null
    // Replace URL-safe base64 characters
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    // Pad if necessary
    const pad = base64.length % 4
    const padded = pad ? base64 + '='.repeat(4 - pad) : base64
    if (typeof atob === 'function') {
      const jsonStr = atob(padded)
      return JSON.parse(jsonStr)
    }
    const buf = Buffer.from(padded, 'base64')
    return JSON.parse(buf.toString('utf-8'))
  } catch {
    return null
  }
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

/**
 * Extracts and decodes the user role directly from the request JWT or headers.
 * Defaults to 'viewer' if unreadable or missing.
 */
export function extractRoleFromRequest(req: Request | NextRequest): Role {
  // 1. Non-production test header override
  if (process.env.NODE_ENV !== 'production') {
    const testRole = req.headers.get('x-test-role')
    if (testRole) {
      return parseRole(testRole)
    }
  }

  // 2. Extract JWT token or check cron secret
  const cronSecret = process.env.CRON_SECRET || process.env.CRON_API_KEY
  const requestCronSecret = req.headers.get('x-cron-secret')
  if (cronSecret && requestCronSecret && requestCronSecret === cronSecret) {
    return 'admin'
  }

  const token = extractTokenFromRequest(req)
  if (token) {
    if (process.env.NODE_ENV === 'development' && token === DEV_MOCK_TOKEN) {
      return 'admin'
    }
    if (cronSecret && token === cronSecret) {
      return 'admin'
    }
    const payload = decodeJwtPayload(token)
    if (payload) {
      const rawRole =
        payload.app_metadata?.role ||
        payload.user_metadata?.role ||
        (payload.role === 'admin' ? 'admin' : undefined)
      if (rawRole) {
        return parseRole(rawRole)
      }
    }
  }

  // 3. Development fallback mode
  if (process.env.NODE_ENV === 'development') {
    const hasSupabaseConfig = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)
    )
    if (!hasSupabaseConfig && !token) {
      return 'admin'
    }
  }

  // Default to the most restrictive role
  return 'viewer'
}
