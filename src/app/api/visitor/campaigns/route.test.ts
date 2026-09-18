import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/visitor/campaigns/route'

describe('Visitor Campaigns API Route Scoping', () => {
  it('rejects unauthenticated requests in production with 401', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/visitor/campaigns')
      const res = await GET(req)
      assert.strictEqual(res.status, 401)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('allows viewer role and returns filtered telemetry object', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = new NextRequest('http://localhost:3000/api/visitor/campaigns', {
        headers: {
          'x-test-role': 'viewer',
        },
      })

      const res = await GET(req)
      assert.strictEqual(res.status, 200)

      const body = await res.json()
      assert.strictEqual(body.ok, true)
      assert.ok(Array.isArray(body.campaigns))

      // If campaigns exist, verify field scoping
      for (const camp of body.campaigns) {
        assert.ok(camp.id)
        assert.ok(camp.name)
        assert.ok(camp.domain)
        assert.ok(camp.status === 'running' || camp.status === 'paused')
        // Sensitive internal fields must NOT be returned
        assert.strictEqual((camp as any).body_template, undefined)
        assert.strictEqual((camp as any).throttling, undefined)
        assert.strictEqual((camp as any).smtp_password, undefined)
        assert.strictEqual((camp as any).leads, undefined)
      }
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
