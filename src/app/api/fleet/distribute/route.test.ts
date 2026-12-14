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

test('POST /api/fleet/distribute: rejects when launch leads exceed 50000 limit', async () => {
  const { POST } = await import('./route')

  const leads = Array.from({ length: 50001 }, (_, i) => ({ email: `user${i}@example.com` }))

  const req = new NextRequest('http://localhost:3000/api/fleet/distribute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({
      action: 'launch',
      title: 'Test Launch',
      leads,
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.equal(json.ok, false)
  assert.match(json.error, /Too many leads in one launch \(max 50000\)\./)
})

test('POST /api/fleet/distribute: accepts 20001 leads (exceeding old 20000 limit)', async () => {
  const { POST } = await import('./route')

  const leads = Array.from({ length: 20001 }, (_, i) => ({ email: `user${i}@example.com` }))

  const req = new NextRequest('http://localhost:3000/api/fleet/distribute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({
      action: 'launch',
      title: 'Test Launch',
      leads,
    }),
  })

  const res = await POST(req)
  const json = await res.json()
  if (res.status === 400 && json?.error?.includes('Too many leads')) {
    assert.fail(`Request rejected due to lead limit: ${json.error}`)
  }
})

test('POST /api/fleet/distribute: handles plan action without throwing', async () => {
  const { POST } = await import('./route')

  const req = new NextRequest('http://localhost:3000/api/fleet/distribute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({
      action: 'plan',
      leadCount: 100,
    }),
  })

  const res = await POST(req)
  // If supabase admin client is unavailable in test environment, it returns 500 with descriptive error, or 200 with plan
  const json = await res.json()
  if (res.status === 200) {
    assert.equal(json.ok, true)
    assert.ok(json.plan)
  } else {
    assert.match(json.error, /Supabase admin client unavailable|Failed to read/)
  }
})
