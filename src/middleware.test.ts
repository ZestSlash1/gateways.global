import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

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

describe('Middleware Role-Based Route Gating', () => {
  it('redirects viewer hitting /campaigns to /visitor', async () => {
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

  it('redirects viewer hitting root / to /visitor', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/', {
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

  it('returns 403 Forbidden for viewer hitting /api/campaigns/blast', async () => {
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

  it('allows admin and operator full access to /campaigns and /api/campaigns/blast', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'

      // Admin access
      const adminReqPage = new NextRequest('http://localhost:3000/campaigns', {
        headers: { cookie: `sb-access-token=${createMockJwt('admin')}` },
      })
      assert.strictEqual((await middleware(adminReqPage)).status, 200)

      const adminReqApi = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: { authorization: `Bearer ${createMockJwt('admin')}` },
      })
      assert.strictEqual((await middleware(adminReqApi)).status, 200)

      // Operator access
      const opReqPage = new NextRequest('http://localhost:3000/campaigns', {
        headers: { cookie: `sb-access-token=${createMockJwt('operator')}` },
      })
      assert.strictEqual((await middleware(opReqPage)).status, 200)

      const opReqApi = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: { authorization: `Bearer ${createMockJwt('operator')}` },
      })
      assert.strictEqual((await middleware(opReqApi)).status, 200)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('supports x-test-role header override for viewer in non-production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = new NextRequest('http://localhost:3000/campaigns', {
        headers: {
          'x-test-role': 'viewer',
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

  it('lets OpenDots bridge calls (under /api/webhooks/) reach their token-checked routes but keeps /api/agents gated', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
      const bridge = new NextRequest('http://localhost:3000/api/webhooks/agent-bridge/overview', {
        headers: { authorization: 'Bearer not-a-jwt-bridge-token-0123456789' },
      })
      assert.strictEqual((await middleware(bridge)).status, 200)

      const viewerAgents = new NextRequest('http://localhost:3000/api/agents/proposals', {
        headers: { authorization: `Bearer ${createMockJwt('viewer')}` },
      })
      assert.strictEqual((await middleware(viewerAgents)).status, 403)

      const anonymousAgents = new NextRequest('http://localhost:3000/api/agents/proposals')
      assert.strictEqual((await middleware(anonymousAgents)).status, 401)
    } finally {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    }
  })
})
