import { describe, it, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/leads/preflight/route'
import { clearDomainMxCache } from '@/lib/server/domain-mx-check'
import { addSuppression } from '@/lib/suppression'

function post(body: unknown, headers: Record<string, string> = { 'x-test-role': 'viewer' }) {
  return new NextRequest('http://localhost:3000/api/leads/preflight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  clearDomainMxCache()
  mock.restoreAll()
})

describe('Leads Preflight Domain Check Route', () => {
  it('rejects unauthenticated requests in production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = post({ domains: ['gmail.com'] }, {})
      const res = await POST(req)
      assert.strictEqual(res.status, 401)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('classifies a mixed batch of dead, live, and typo domains', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'

      mock.method(dns.promises, 'resolveMx', async (domain: string) => {
        if (domain === 'dead-domain.test') {
          const err = new Error('ENOTFOUND') as NodeJS.ErrnoException
          err.code = 'ENOTFOUND'
          throw err
        }
        return [{ exchange: `mx.${domain}`, priority: 10 }]
      })
      mock.method(dns.promises, 'resolve4', async () => {
        const err = new Error('ENOTFOUND') as NodeJS.ErrnoException
        err.code = 'ENOTFOUND'
        throw err
      })
      mock.method(dns.promises, 'resolve6', async () => {
        const err = new Error('ENOTFOUND') as NodeJS.ErrnoException
        err.code = 'ENOTFOUND'
        throw err
      })

      const req = post({ domains: ['acme.com', 'dead-domain.test', 'gmial.com'] })
      const res = await POST(req)
      assert.strictEqual(res.status, 200)

      const body = await res.json()
      const byDomain = Object.fromEntries(body.results.map((r: any) => [r.domain, r]))

      assert.strictEqual(byDomain['acme.com'].mailServerStatus, 'ok')
      assert.strictEqual(byDomain['acme.com'].isTypoDomain, false)

      assert.strictEqual(byDomain['dead-domain.test'].mailServerStatus, 'no-mail-server')

      assert.strictEqual(byDomain['gmial.com'].isTypoDomain, true)
      assert.strictEqual(byDomain['gmial.com'].typoOf, 'gmail.com')
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('deduplicates repeated domains in the request', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const resolveMx = mock.method(dns.promises, 'resolveMx', async () => [
        { exchange: 'mx.example.test', priority: 10 },
      ])

      const req = post({ domains: ['example.test', 'example.test', 'EXAMPLE.TEST'] })
      const res = await POST(req)
      const body = await res.json()

      assert.strictEqual(body.results.length, 1)
      assert.strictEqual(resolveMx.mock.callCount(), 1)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('flags an already-suppressed email without a second manual check later', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      await addSuppression('gateways.global', 'bounced@example.test', 'hard_bounce')

      const req = post({
        emails: ['bounced@example.test', 'clean@example.test'],
        suppressionDomain: 'gateways.global',
      })
      const res = await POST(req)
      assert.strictEqual(res.status, 200)

      const body = await res.json()
      const suppressedEmails = body.suppressed.map((s: any) => s.email)
      assert.ok(suppressedEmails.includes('bounced@example.test'))
      assert.ok(!suppressedEmails.includes('clean@example.test'))
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
