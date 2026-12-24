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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

test('POST /api/campaigns/suppression-check: rejects when emails exceed 50000 limit', async () => {
  const { POST } = await import('./route')

  const emails = Array.from({ length: 50001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/campaigns/suppression-check', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({ emails }),
  })

  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.match(json.error, /Too many emails in a single request \(max 50000\)/)
})

test('POST /api/campaigns/suppression-check: accepts 20001 emails (exceeding old 20000 limit)', async () => {
  const { POST } = await import('./route')

  const emails = Array.from({ length: 20001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/campaigns/suppression-check', {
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
