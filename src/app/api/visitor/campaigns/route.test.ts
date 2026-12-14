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

  it('lets the viewer role through and reports a missing database as an error', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = new NextRequest('http://localhost:3000/api/visitor/campaigns', {
        headers: {
          'x-test-role': 'viewer',
        },
      })

      // Supabase isn't configured in tests. This used to answer ok with an
      // empty list, which the page shows as "No Blast Currently Running".
      const res = await GET(req)
      assert.notStrictEqual(res.status, 401)
      assert.notStrictEqual(res.status, 403)
      assert.strictEqual(res.status, 500)
      const body = await res.json()
      assert.match(body.error, /Supabase is not configured/)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
