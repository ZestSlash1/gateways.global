try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('module')
  const origRequire = mod.prototype.require
  mod.prototype.require = function (path: string) {
    if (path === 'server-only') {
      return {}
    }
    return origRequire.apply(this, arguments)
  }
} catch {
  // Ignore
}

import dns from 'node:dns'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

test('POST /api/leads/preflight: returns domain results and reacher mailbox verifications when configured', async (t) => {
  // example.com publishes Null MX. This test needs a positive DNS fixture.
  t.mock.method(dns.promises, 'resolveMx', async () => [{ exchange: 'mx.example.test', priority: 10 }])
  const originalEnv = process.env.REACHER_API_URL
  const originalFetch = globalThis.fetch
  t.after(() => {
    process.env.REACHER_API_URL = originalEnv
    globalThis.fetch = originalFetch
  })

  process.env.REACHER_API_URL = 'http://127.0.0.1:8085'

  globalThis.fetch = async (url, init) => {
    const urlStr = url.toString()
    if (urlStr.includes('/v0/check')) {
      const body = JSON.parse(init?.body as string)
      return new Response(
        JSON.stringify({
          input: body.to_email,
          is_reachable: 'safe',
          misc: { is_disposable: false, is_role_account: false },
          mx: { accepts_mail: true },
          smtp: { can_connect_smtp: true, is_catch_all: false, is_deliverable: true, is_disabled: false },
          syntax: { is_valid_syntax: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    return new Response(JSON.stringify({}), { status: 200 })
  }

  const { POST } = await import('./route')

  const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({
      domains: ['example.com'],
      emails: ['test@example.com'],
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 200)
  const json = await res.json()

  assert.ok(Array.isArray(json.results))
  assert.ok(Array.isArray(json.suppressed))
  assert.ok(Array.isArray(json.mailboxVerifications))
  assert.equal(json.reacherActive, true)
  assert.equal(json.mailboxVerifications.length, 1)
  assert.equal(json.mailboxVerifications[0].email, 'test@example.com')
  assert.equal(json.mailboxVerifications[0].reachability, 'safe')
})

test('POST /api/leads/preflight: rejects when emails exceed 50000 limit', async () => {
  const { POST } = await import('./route')

  const emails = Array.from({ length: 50001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({ emails }),
  })

  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.match(json.error, /Too many emails in a single request \(max 50000\)/)
})

test('POST /api/leads/preflight: accepts 20001 emails (exceeding old 20000 limit)', async () => {
  const { POST } = await import('./route')

  const emails = Array.from({ length: 20001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({ emails }),
  })

  const res = await POST(req)
  const json = await res.json()
  if (res.status === 400 && json?.error?.includes('Too many emails')) {
    assert.fail(`Request rejected due to email limit: ${json.error}`)
  }
})
