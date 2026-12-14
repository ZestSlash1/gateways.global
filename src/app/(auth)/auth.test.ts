import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest, NextResponse } from 'next/server'
import {
  ROLE_HIERARCHY,
  hasRolePermission,
  parseRole,
  requireRole,
  getSessionUser,
  setAuthCookies,
  clearAuthCookies,
  AUTH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  DEFAULT_AUTH_COOKIE_OPTIONS,
  DEV_MOCK_USER,
  DEV_MOCK_TOKEN,
} from '@/lib/server/auth'
import { middleware } from '@/middleware'

describe('Agent D: Auth & RBAC Architecture', () => {
  describe('Role Hierarchy & RBAC Permissions', () => {
    it('enforces admin > operator > viewer ranking', () => {
      assert.strictEqual(ROLE_HIERARCHY.viewer, 1)
      assert.strictEqual(ROLE_HIERARCHY.operator, 2)
      assert.strictEqual(ROLE_HIERARCHY.admin, 3)
      assert.ok(ROLE_HIERARCHY.admin > ROLE_HIERARCHY.operator)
      assert.ok(ROLE_HIERARCHY.operator > ROLE_HIERARCHY.viewer)
    })

    it('validates viewer requirements: accepts viewer, operator, and admin', () => {
      assert.strictEqual(hasRolePermission('viewer', 'viewer'), true)
      assert.strictEqual(hasRolePermission('operator', 'viewer'), true)
      assert.strictEqual(hasRolePermission('admin', 'viewer'), true)
    })

    it('validates operator requirements: rejects viewer, accepts operator and admin', () => {
      assert.strictEqual(hasRolePermission('viewer', 'operator'), false)
      assert.strictEqual(hasRolePermission('operator', 'operator'), true)
      assert.strictEqual(hasRolePermission('admin', 'operator'), true)
    })

    it('validates admin requirements: rejects viewer and operator, accepts only admin', () => {
      assert.strictEqual(hasRolePermission('viewer', 'admin'), false)
      assert.strictEqual(hasRolePermission('operator', 'admin'), false)
      assert.strictEqual(hasRolePermission('admin', 'admin'), true)
    })

    it('normalizes role strings correctly', () => {
      assert.strictEqual(parseRole('ADMIN'), 'admin')
      assert.strictEqual(parseRole('Operator'), 'operator')
      assert.strictEqual(parseRole('viewer'), 'viewer')
      assert.strictEqual(parseRole('unknown'), 'viewer')
      assert.strictEqual(parseRole(null), 'viewer')
    })
  })

  describe('Cookie Session Helpers', () => {
    it('configures default cookie options with HttpOnly and SameSite=lax', () => {
      assert.strictEqual(DEFAULT_AUTH_COOKIE_OPTIONS.httpOnly, true)
      assert.strictEqual(DEFAULT_AUTH_COOKIE_OPTIONS.sameSite, 'lax')
      assert.strictEqual(DEFAULT_AUTH_COOKIE_OPTIONS.path, '/')
    })

    it('sets session cookies with proper attributes on NextResponse', () => {
      const res = NextResponse.next()
      setAuthCookies(res, {
        accessToken: 'test-jwt-access-token',
        refreshToken: 'test-jwt-refresh-token',
        maxAge: 3600,
      })

      const accessCookie = res.cookies.get(AUTH_COOKIE_NAME)
      assert.ok(accessCookie)
      assert.strictEqual(accessCookie.value, 'test-jwt-access-token')
      assert.strictEqual(accessCookie.httpOnly, true)
      assert.strictEqual(accessCookie.sameSite, 'lax')
      assert.strictEqual(accessCookie.path, '/')

      const refreshCookie = res.cookies.get(REFRESH_COOKIE_NAME)
      assert.ok(refreshCookie)
      assert.strictEqual(refreshCookie.value, 'test-jwt-refresh-token')
    })

    it('clears session cookies on NextResponse', () => {
      const res = NextResponse.next()
      clearAuthCookies(res)

      const accessCookie = res.cookies.get(AUTH_COOKIE_NAME)
      assert.ok(accessCookie)
      assert.strictEqual(accessCookie.value, '')
      assert.strictEqual(accessCookie.maxAge, 0)

      const refreshCookie = res.cookies.get(REFRESH_COOKIE_NAME)
      assert.ok(refreshCookie)
      assert.strictEqual(refreshCookie.value, '')
      assert.strictEqual(refreshCookie.maxAge, 0)
    })
  })

  describe('In-Body RBAC Guard: requireRole', () => {
    it('returns 403 Forbidden when user role is insufficient', async () => {
      const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: {
          'x-test-role': 'viewer',
        },
      })

      const result = await requireRole(req, 'operator')
      assert.strictEqual(result.user, null)
      assert.ok(result.errorResponse)
      assert.strictEqual(result.errorResponse.status, 403)

      const body = await result.errorResponse.json()
      assert.strictEqual(body.code, 'FORBIDDEN')
      assert.strictEqual(body.requiredRole, 'operator')
      assert.strictEqual(body.error, 'Forbidden: Insufficient role permissions')
    })

    it('allows request when user meets required role', async () => {
      const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: {
          'x-test-role': 'operator',
          'x-test-user-id': 'op-123',
          'x-test-email': 'operator@gateways.global',
        },
      })

      const result = await requireRole(req, 'operator')
      assert.strictEqual(result.errorResponse, null)
      assert.ok(result.user)
      assert.strictEqual(result.user.role, 'operator')
      assert.strictEqual(result.user.email, 'operator@gateways.global')
    })

    it('allows higher role (admin) to access lower required role (operator/viewer)', async () => {
      const req = new NextRequest('http://localhost:3000/api/dns/verify', {
        headers: {
          'x-test-role': 'admin',
        },
      })

      const resultViewer = await requireRole(req, 'viewer')
      assert.strictEqual(resultViewer.errorResponse, null)
      assert.strictEqual(resultViewer.user?.role, 'admin')

      const resultOperator = await requireRole(req, 'operator')
      assert.strictEqual(resultOperator.errorResponse, null)
      assert.strictEqual(resultOperator.user?.role, 'admin')
    })

    it('returns 401 Unauthorized in production when unauthenticated', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/api/campaigns/blast')
        const result = await requireRole(req, 'viewer')

        assert.strictEqual(result.user, null)
        assert.ok(result.errorResponse)
        assert.strictEqual(result.errorResponse.status, 401)

        const body = await result.errorResponse.json()
        assert.strictEqual(body.code, 'UNAUTHORIZED')
        assert.strictEqual(body.error, 'Unauthorized')
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('falls back to mock admin user in development mode when unauthenticated', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'development'

        const req = new NextRequest('http://localhost:3000/api/campaigns/blast')
        const user = await getSessionUser(req)

        assert.ok(user)
        assert.strictEqual(user.id, DEV_MOCK_USER.id)
        assert.strictEqual(user.email, DEV_MOCK_USER.email)
        assert.strictEqual(user.role, 'admin')
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })
  })

  describe('Next.js Perimeter Middleware', () => {
    it('allows explicit allowlist routes without authentication', async () => {
      const allowlistPaths = [
        'http://localhost:3000/api/unsubscribe',
        'http://localhost:3000/api/unsubscribe/token123',
        'http://localhost:3000/api/webhooks/resend',
        'http://localhost:3000/api/cron/bounce-guard',
        'http://localhost:3000/login',
        'http://localhost:3000/callback',
        'http://localhost:3000/auth/callback',
        'http://localhost:3000/favicon.ico',
        'http://localhost:3000/_next/static/chunks/main.js',
        'http://localhost:3000/public/logo.svg',
      ]

      for (const url of allowlistPaths) {
        const req = new NextRequest(url)
        const res = await middleware(req)
        assert.strictEqual(res.status, 200, `Expected 200 for allowlisted route: ${url}`)
      }
    })

    it('redirects unauthenticated page requests to /login with redirect parameter', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/analytics')
        const res = await middleware(req)

        assert.strictEqual(res.status, 307)
        const location = res.headers.get('location')
        assert.ok(location)
        assert.ok(location.includes('/login'))
        assert.ok(location.includes('redirect=%2Fanalytics'))
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('returns 401 JSON for unauthenticated private API routes', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/api/campaigns/blast')
        const res = await middleware(req)

        assert.strictEqual(res.status, 401)
        const body = await res.json()
        assert.strictEqual(body.code, 'UNAUTHORIZED')
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    function createMockJwt(role: string): string {
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
      const payload = Buffer.from(
        JSON.stringify({
          sub: 'test-user-id',
          email: `${role}@gateways.global`,
          app_metadata: { role },
        })
      ).toString('base64url')
      return `${header}.${payload}.mock-sig`
    }

    it('allows authenticated admin requests through when cookie is provided', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/campaigns', {
          headers: {
            cookie: `sb-access-token=${createMockJwt('admin')}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 200)
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('allows authenticated operator requests through when Authorization Bearer header is provided', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
          headers: {
            authorization: `Bearer ${createMockJwt('operator')}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 200)
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('redirects viewer role hitting protected page to /visitor', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/campaigns', {
          headers: {
            cookie: `sb-access-token=${createMockJwt('viewer')}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 307)
        const location = res.headers.get('location')
        assert.ok(location)
        assert.ok(location.endsWith('/visitor'))
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('returns 403 Forbidden for viewer role hitting protected API routes', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
          headers: {
            authorization: `Bearer ${createMockJwt('viewer')}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 403)
        const body = await res.json()
        assert.strictEqual(body.code, 'FORBIDDEN')
        assert.strictEqual(body.requiredRole, 'operator')
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('allows viewer role to access /visitor and /api/visitor/ routes', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const reqPage = new NextRequest('http://localhost:3000/visitor', {
          headers: {
            cookie: `sb-access-token=${createMockJwt('viewer')}`,
          },
        })
        assert.strictEqual((await middleware(reqPage)).status, 200)

        const reqApi = new NextRequest('http://localhost:3000/api/visitor/campaigns', {
          headers: {
            authorization: `Bearer ${createMockJwt('viewer')}`,
          },
        })
        assert.strictEqual((await middleware(reqApi)).status, 200)
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })

    it('treats DEV_MOCK_TOKEN as admin in development even when Supabase is configured', async () => {
      const prevEnv = process.env.NODE_ENV
      const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY
      try {
        ;(process.env as any).NODE_ENV = 'development'
        process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

        const req = new NextRequest('http://localhost:3000/campaigns/new', {
          headers: {
            cookie: `${AUTH_COOKIE_NAME}=${DEV_MOCK_TOKEN}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 200)

        const user = await getSessionUser(req)
        assert.strictEqual(user?.id, DEV_MOCK_USER.id)
        assert.strictEqual(user?.role, 'admin')
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
        if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
        else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
        if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
        else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey
      }
    })

    it('rejects DEV_MOCK_TOKEN as viewer in production', async () => {
      const prevEnv = process.env.NODE_ENV
      try {
        ;(process.env as any).NODE_ENV = 'production'

        const req = new NextRequest('http://localhost:3000/campaigns/new', {
          headers: {
            cookie: `${AUTH_COOKIE_NAME}=${DEV_MOCK_TOKEN}`,
          },
        })
        const res = await middleware(req)
        assert.strictEqual(res.status, 307)
        assert.ok(res.headers.get('location')?.endsWith('/visitor'))
      } finally {
        ;(process.env as any).NODE_ENV = prevEnv
      }
    })
  })
})

