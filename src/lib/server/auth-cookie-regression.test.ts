import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import {
  getSessionUser,
  requireRole,
  setSupabaseAdminClientForTests,
  AUTH_COOKIE_NAME,
} from '@/lib/server/auth'
import type { SupabaseClient } from '@supabase/supabase-js'

describe('Auth Regression Test: Cookie-First & Bearer Fallback (Amendment 4)', () => {
  let mockUsers: Record<string, any> = {}

  beforeEach(() => {
    mockUsers = {
      'cookie-admin-token': {
        id: 'cookie-admin-id',
        email: 'admin-cookie@gateways.global',
        app_metadata: { role: 'admin' },
        user_metadata: {},
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'cookie-operator-token': {
        id: 'cookie-op-id',
        email: 'operator-cookie@gateways.global',
        app_metadata: { role: 'operator' },
        user_metadata: {},
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'bearer-viewer-token': {
        id: 'bearer-viewer-id',
        email: 'viewer-bearer@gateways.global',
        app_metadata: { role: 'viewer' },
        user_metadata: {},
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'bearer-admin-token': {
        id: 'bearer-admin-id',
        email: 'admin-bearer@gateways.global',
        app_metadata: { role: 'admin' },
        user_metadata: {},
        created_at: '2026-09-25T00:00:00.000Z',
      },
    }

    const mockClient = {
      auth: {
        getUser: async (token: string) => {
          const user = mockUsers[token]
          if (user) {
            return { data: { user }, error: null }
          }
          return { data: { user: null }, error: new Error('Invalid token') }
        },
      },
    } as unknown as SupabaseClient

    setSupabaseAdminClientForTests(mockClient)
  })

  afterEach(() => {
    setSupabaseAdminClientForTests(null)
  })

  it('1. Cookie authentication produces identical baseline results for cookie session', async () => {
    const req = new NextRequest('http://localhost:3000/api/campaigns', {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=cookie-operator-token`,
      },
    })

    const user = await getSessionUser(req)
    assert.ok(user, 'User must authenticate via cookie')
    assert.strictEqual(user.id, 'cookie-op-id')
    assert.strictEqual(user.email, 'operator-cookie@gateways.global')
    assert.strictEqual(user.role, 'operator')

    // RBAC: Operator meets operator requirement
    const allowed = await requireRole(req, 'operator')
    assert.strictEqual(allowed.errorResponse, null)
    assert.strictEqual(allowed.user?.role, 'operator')
  })

  it('2. Cookie auth runs FIRST: cookie session takes absolute precedence over Bearer header', async () => {
    // Request has BOTH a cookie token (operator) AND a Bearer token (viewer)
    const req = new NextRequest('http://localhost:3000/api/campaigns', {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=cookie-operator-token`,
        authorization: 'Bearer bearer-viewer-token',
      },
    })

    const user = await getSessionUser(req)
    assert.ok(user, 'User must be authenticated')
    // MUST match cookie user, NOT bearer user
    assert.strictEqual(user.id, 'cookie-op-id', 'Must resolve cookie user, not bearer user')
    assert.strictEqual(user.email, 'operator-cookie@gateways.global')
    assert.strictEqual(user.role, 'operator', 'Must resolve role from cookie, not bearer')

    // Even if Bearer is invalid/garbage, cookie session still succeeds
    const reqWithBadBearer = new NextRequest('http://localhost:3000/api/campaigns', {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=cookie-operator-token`,
        authorization: 'Bearer completely-invalid-expired-jwt',
      },
    })

    const userFromBadBearerReq = await getSessionUser(reqWithBadBearer)
    assert.ok(userFromBadBearerReq, 'Cookie must still authenticate even with invalid Bearer')
    assert.strictEqual(userFromBadBearerReq.id, 'cookie-op-id')
    assert.strictEqual(userFromBadBearerReq.role, 'operator')
  })

  it('3. Bearer-token auth is strictly a fallback when no cookie session exists', async () => {
    // Request has ONLY Bearer token, NO cookie
    const req = new NextRequest('http://localhost:3000/api/mobile/dashboard', {
      headers: {
        authorization: 'Bearer bearer-admin-token',
      },
    })

    const user = await getSessionUser(req)
    assert.ok(user, 'Bearer token authenticates mobile request when no cookie is present')
    assert.strictEqual(user.id, 'bearer-admin-id')
    assert.strictEqual(user.email, 'admin-bearer@gateways.global')
    assert.strictEqual(user.role, 'admin')

    const allowed = await requireRole(req, 'admin')
    assert.strictEqual(allowed.errorResponse, null)
    assert.strictEqual(allowed.user?.role, 'admin')
  })

  it('4. Rejects request when neither cookie nor Bearer token is provided', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/campaigns')

      const user = await getSessionUser(req)
      assert.strictEqual(user, null)

      const result = await requireRole(req, 'viewer')
      assert.strictEqual(result.user, null)
      assert.strictEqual(result.errorResponse.status, 401)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
