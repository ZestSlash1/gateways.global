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

test('POST /api/fleet/missions/allocated: rejects when emails exceed 50000 limit', async () => {
  const { POST } = await import('./route')

  // Generate 50001 emails
  const emails = Array.from({ length: 50001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/fleet/missions/allocated', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ emails }),
  })

  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.equal(json.ok, false)
  assert.match(json.error, /Too many emails in one request \(max 50000\)/)
})

test('POST /api/fleet/missions/allocated: accepts 20001 emails (exceeding old 20000 limit)', async () => {
  const { POST } = await import('./route')

  // 20001 emails was rejected under the 20000 limit
  const emails = Array.from({ length: 20001 }, (_, i) => `user${i}@example.com`)

  const req = new NextRequest('http://localhost:3000/api/fleet/missions/allocated', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ emails }),
  })

  const res = await POST(req)
  // Under old 20000 limit, status is 400 with "Too many emails in one request (max 20000)"
  // Under new 50000 limit, it does not fail with 400 email limit error
  const json = await res.json()
  if (res.status === 400) {
    assert.fail(`Request unexpectedly failed with 400: ${JSON.stringify(json)}`)
  }
})
