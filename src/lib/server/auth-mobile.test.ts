import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import {
  getSessionUser,
  requireRole,
  setSupabaseAdminClientForTests,
} from '@/lib/server/auth'
import type { SupabaseClient } from '@supabase/supabase-js'

describe('Mobile Auth: Bearer Token & Metadata Security', () => {
  let mockUsers: Record<string, any> = {}

  beforeEach(() => {
    mockUsers = {
      'valid-app-admin-token': {
        id: 'user-admin-1',
        email: 'admin@gateways.global',
        app_metadata: { role: 'admin' },
        user_metadata: { role: 'viewer' },
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'valid-app-operator-token': {
        id: 'user-op-2',
        email: 'operator@gateways.global',
        app_metadata: { role: 'operator' },
        user_metadata: {},
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'tampered-user-metadata-token': {
        id: 'user-attacker-3',
        email: 'attacker@gateways.global',
        // Attacker attempts privilege escalation by injecting role: admin in user-editable metadata
        app_metadata: {},
        user_metadata: { role: 'admin' },
        created_at: '2026-09-25T00:00:00.000Z',
      },
      'tampered-viewer-user-metadata-admin-token': {
        id: 'user-viewer-4',
        email: 'viewer@gateways.global',
        // User is legitimate viewer in app_metadata, but sets role: admin in user_metadata
        app_metadata: { role: 'viewer' },
        user_metadata: { role: 'admin' },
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

  it('accepts Authorization: Bearer <token> and extracts role from app_metadata', async () => {
    const req = new NextRequest('http://localhost:3000/api/mobile/dashboard', {
      headers: {
        authorization: 'Bearer valid-app-admin-token',
      },
    })

    const user = await getSessionUser(req)
    assert.ok(user, 'User should be authenticated')
    assert.strictEqual(user.id, 'user-admin-1')
    assert.strictEqual(user.email, 'admin@gateways.global')
    assert.strictEqual(user.role, 'admin')
  })

  it('SECURITY: user who sets role=admin in user_metadata does NOT get admin (privilege escalation blocked)', async () => {
    // 1. User with empty app_metadata attempting role=admin via user_metadata
    const req1 = new NextRequest('http://localhost:3000/api/mobile/dashboard', {
      headers: {
        authorization: 'Bearer tampered-user-metadata-token',
      },
    })

    const user1 = await getSessionUser(req1)
    assert.ok(user1, 'User should be authenticated')
    assert.strictEqual(user1.role, 'viewer', 'Must default to viewer, NOT admin')

    // 2. User with app_metadata.role: viewer attempting role=admin via user_metadata
    const req2 = new NextRequest('http://localhost:3000/api/mobile/dashboard', {
      headers: {
        authorization: 'Bearer tampered-viewer-user-metadata-admin-token',
      },
    })

    const user2 = await getSessionUser(req2)
    assert.ok(user2, 'User should be authenticated')
    assert.strictEqual(user2.role, 'viewer', 'Must strictly honor app_metadata.role and reject user_metadata')

    // 3. RBAC guard blocks them from admin routes
    const adminCheck = await requireRole(req1, 'admin')
    assert.strictEqual(adminCheck.user, null)
    assert.strictEqual(adminCheck.errorResponse?.status, 403)

    const opCheck = await requireRole(req1, 'operator')
    assert.strictEqual(opCheck.user, null)
    assert.strictEqual(opCheck.errorResponse?.status, 403)
  })

  it('enforces RBAC via requireRole for Bearer mobile requests', async () => {
    const reqOp = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      headers: {
        authorization: 'Bearer valid-app-operator-token',
      },
    })

    // Operator accessing operator endpoint -> succeeds
    const opAllowed = await requireRole(reqOp, 'operator')
    assert.strictEqual(opAllowed.errorResponse, null)
    assert.strictEqual(opAllowed.user?.role, 'operator')

    // Operator accessing admin endpoint -> 403 Forbidden
    const opBlocked = await requireRole(reqOp, 'admin')
    assert.strictEqual(opBlocked.user, null)
    assert.strictEqual(opBlocked.errorResponse?.status, 403)
  })

  it('returns 401 Unauthorized for invalid Bearer token in production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/mobile/dashboard', {
        headers: {
          authorization: 'Bearer invalid-token-xyz',
        },
      })

      const res = await requireRole(req, 'viewer')
      assert.strictEqual(res.user, null)
      assert.strictEqual(res.errorResponse.status, 401)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
