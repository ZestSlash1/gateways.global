import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

// Stub server-only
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
} catch {}

let postHandler: typeof import('./route').POST

async function getPost() {
  if (!postHandler) {
    const route = await import('./route')
    postHandler = route.POST
  }
  return postHandler
}

test('Content Quality API: returns grade A for clean email', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/campaigns/content-quality', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({
      subject: 'Quick question for {{company}}',
      bodyText: 'Hi {{firstName}}, wondering if you need cross-border payment gateway support.',
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.result.grade, 'A')
  assert.equal(json.result.isSafe, true)
})

test('Content Quality API: identifies spam triggers and fake thread prefix', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/campaigns/content-quality', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({
      subject: 'Re: 100% FREE URGENT CASH BONUS',
      bodyText: 'Click here immediately to claim your prize.',
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.result.isSafe, false)
  assert.ok(json.result.issues.length >= 2)
})
