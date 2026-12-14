// Polyfill/stub 'server-only' in test runner environment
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

test('/api/seeds: authentication and role check', async () => {
  const { GET, POST, DELETE } = await import('@/app/api/seeds/route')

  // Viewer role is rejected
  const req = new NextRequest('http://localhost:3000/api/seeds', {
    headers: { 'x-test-role': 'viewer' },
  })
  const res = await GET(req)
  assert.equal(res.status, 403)

  const postReq = new NextRequest('http://localhost:3000/api/seeds', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({ email: 'test@gmail.com' }),
  })
  const postRes = await POST(postReq)
  assert.equal(postRes.status, 403)

  const delReq = new NextRequest('http://localhost:3000/api/seeds?id=123', {
    method: 'DELETE',
    headers: { 'x-test-role': 'viewer' },
  })
  const delRes = await DELETE(delReq)
  assert.equal(delRes.status, 403)
})

test('/api/seeds: validation on POST', async () => {
  const { POST } = await import('@/app/api/seeds/route')

  // 1. Missing email
  const req1 = new NextRequest('http://localhost:3000/api/seeds', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ email: '' }),
  })
  const res1 = await POST(req1)
  assert.equal(res1.status, 400)
  const json1 = await res1.json()
  assert.ok(json1.error.includes('email is required'))

  // 2. Invalid email format
  const req2 = new NextRequest('http://localhost:3000/api/seeds', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ email: 'not-an-email' }),
  })
  const res2 = await POST(req2)
  assert.equal(res2.status, 400)
  const json2 = await res2.json()
  assert.ok(json2.error.includes('Valid email address'))
})
