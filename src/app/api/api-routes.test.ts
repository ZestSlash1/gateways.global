// Polyfill/stub 'server-only' in test runner environment before importing server routes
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
import { clearRateLimitMemoryStore } from '@/app/api/_lib/rate-limit'

test('/api/ai/ollama: requires operator role and validates prompt', async () => {
  clearRateLimitMemoryStore()
  const { POST } = await import('@/app/api/ai/ollama/route')

  // 1. Viewer role is forbidden
  const forbiddenReq = new NextRequest('http://localhost:3000/api/ai/ollama', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'viewer' },
    body: JSON.stringify({ prompt: 'Hello' }),
  })
  const resForbidden = await POST(forbiddenReq)
  assert.equal(resForbidden.status, 403)

  // 2. Empty prompt fails validation (400)
  const invalidReq = new NextRequest('http://localhost:3000/api/ai/ollama', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ prompt: '' }),
  })
  const resInvalid = await POST(invalidReq)
  assert.equal(resInvalid.status, 400)

  // 3. Valid prompt with Ollama unreachable returns an honest error, not canned
  // copy dressed up as AI output.
  const validReq = new NextRequest('http://localhost:3000/api/ai/ollama', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ prompt: 'Generate high converting sales copy' }),
  })
  const resValid = await POST(validReq)
  assert.equal(resValid.status, 503)
  const json = await resValid.json()
  assert.equal(json.success, false)
  assert.equal(json.text, '')
  assert.ok(json.offlineNotice.length > 0)
})

test('/api/dns/verify: enforces role, validation, and returns records', async () => {
  clearRateLimitMemoryStore()
  const { POST, GET } = await import('@/app/api/dns/verify/route')

  // 1. POST invalid domain returns 400
  const invalidReq = new NextRequest('http://localhost:3000/api/dns/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ domain: '' }),
  })
  const resInvalid = await POST(invalidReq)
  assert.equal(resInvalid.status, 400)

  // 2. POST valid domain returns verification results
  const validReq = new NextRequest('http://localhost:3000/api/dns/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ domain: 'gateways.global' }),
  })
  const resValid = await POST(validReq)
  assert.equal(resValid.status, 200)
  const json = await resValid.json()
  assert.equal(json.success, true)
  assert.equal(json.domain, 'gateways.global')
  assert.ok(Array.isArray(json.records))

  // 3. GET endpoint validates query params
  const getReq = new NextRequest('http://localhost:3000/api/dns/verify?domain=gateways.global', {
    method: 'GET',
    headers: { 'x-test-role': 'operator' },
  })
  const resGet = await GET(getReq)
  assert.equal(resGet.status, 200)
})

test('/api/go-live: validates domain and boolean confirm flag', async () => {
  clearRateLimitMemoryStore()
  const { POST } = await import('@/app/api/go-live/route')

  // Missing confirm returns 400
  const missingConfirmReq = new NextRequest('http://localhost:3000/api/go-live', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ domain: 'gateways.global' }),
  })
  const resMissing = await POST(missingConfirmReq)
  assert.equal(resMissing.status, 400)
})

test('/api/unsubscribe: public endpoint with IP rate limit and email validation', async () => {
  clearRateLimitMemoryStore()
  const { POST, GET } = await import('@/app/api/unsubscribe/route')

  // 1. Invalid email returns 400
  const invalidReq = new NextRequest('http://localhost:3000/api/unsubscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email' }),
  })
  const resInvalid = await POST(invalidReq)
  assert.equal(resInvalid.status, 400)

  // 2. Valid email succeeds
  const validReq = new NextRequest('http://localhost:3000/api/unsubscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'lead@example.com', domain: 'gateways.global' }),
  })
  const resValid = await POST(validReq)
  assert.equal(resValid.status, 200)
  const json = await resValid.json()
  assert.equal(json.ok, true)
  assert.equal(json.email, 'lead@example.com')

  // 3. GET link unsubscribe succeeds
  const getReq = new NextRequest('http://localhost:3000/api/unsubscribe?email=click@example.com&domain=gateways.global', {
    method: 'GET',
  })
  const resGet = await GET(getReq)
  assert.equal(resGet.status, 200)
  const getJson = await resGet.json()
  assert.equal(getJson.ok, true)
  assert.equal(getJson.email, 'click@example.com')
})
