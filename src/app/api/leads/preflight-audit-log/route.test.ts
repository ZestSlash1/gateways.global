import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/leads/preflight-audit-log/route'

function post(body: unknown, headers: Record<string, string> = { 'x-test-role': 'viewer' }) {
  return new NextRequest('http://localhost:3000/api/leads/preflight-audit-log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

describe('Leads Preflight Audit Log Route', () => {
  it('rejects unauthenticated requests in production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = post(
        { filename: 'leads.csv', counts: { total: 1 } },
        {}
      )
      const res = await POST(req)
      assert.strictEqual(res.status, 401)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('rejects a request with missing counts', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = post({ filename: 'leads.csv' })
      const res = await POST(req)
      assert.strictEqual(res.status, 400)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('accepts a well-formed preflight summary', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = post({
        filename: 'leads.csv',
        counts: {
          total: 10,
          valid: 6,
          invalidSyntax: 1,
          duplicates: 1,
          likelyTypoDomain: 1,
          noMailServer: 1,
          alreadySuppressed: 0,
        },
      })
      const res = await POST(req)
      assert.strictEqual(res.status, 200)
      const body = await res.json()
      assert.strictEqual(body.ok, true)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
