import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ollamaRequestSchema,
  blastRequestSchema,
  dnsVerifyRequestSchema,
  goLiveRequestSchema,
  unsubscribeRequestSchema,
} from './schemas'
import {
  checkMemoryRateLimit,
  checkRateLimit,
  clearRateLimitMemoryStore,
  getClientIp,
} from '@/app/api/_lib/rate-limit'

// ============================================================================
// 1. Zod Schema Unit Tests
// ============================================================================

test('ollamaRequestSchema: validates required prompt and optional parameters', () => {
  // Valid prompt
  const valid = ollamaRequestSchema.safeParse({ prompt: 'Write an email' })
  assert.equal(valid.success, true)
  if (valid.success) {
    assert.equal(valid.data.mode, 'generate')
  }

  // Missing or empty prompt fails
  const empty = ollamaRequestSchema.safeParse({ prompt: '' })
  assert.equal(empty.success, false)

  const missing = ollamaRequestSchema.safeParse({})
  assert.equal(missing.success, false)

  // Valid full options
  const full = ollamaRequestSchema.safeParse({
    prompt: 'Improve this draft',
    model: 'llama3.2',
    mode: 'rewrite',
    currentCopy: 'Hey there',
    company: 'Acme Corp',
    temperature: 0.7,
  })
  assert.equal(full.success, true)
})

test('blastRequestSchema: validates campaignId, action, and lead list', () => {
  // String campaignId
  const validString = blastRequestSchema.safeParse({
    campaignId: 'camp-1234',
    action: 'start',
  })
  assert.equal(validString.success, true)

  // Numeric campaignId
  const validNumber = blastRequestSchema.safeParse({
    campaignId: 42,
    action: 'pause',
  })
  assert.equal(validNumber.success, true)

  // Missing campaignId fails
  const missing = blastRequestSchema.safeParse({ action: 'start' })
  assert.equal(missing.success, false)

  // Valid leads array (emails or lead objects)
  const validLeads = blastRequestSchema.safeParse({
    campaignId: 'camp-leads',
    leads: [
      'founder@example.com',
      { email: 'sarah@startup.io', name: 'Sarah', company: 'Startup' },
    ],
  })
  assert.equal(validLeads.success, true)

  // Invalid email format fails
  const invalidLead = blastRequestSchema.safeParse({
    campaignId: 'camp-leads',
    leads: ['not-an-email'],
  })
  assert.equal(invalidLead.success, false)
})

test('dnsVerifyRequestSchema: validates valid domains and rejects malformed domains', () => {
  // Valid domains
  assert.equal(dnsVerifyRequestSchema.safeParse({ domain: 'gateways.global' }).success, true)
  assert.equal(dnsVerifyRequestSchema.safeParse({ domain: 'mail.sub.example.com' }).success, true)
  assert.equal(dnsVerifyRequestSchema.safeParse({ domain: 'https://example.com' }).success, true)

  // Invalid domains
  assert.equal(dnsVerifyRequestSchema.safeParse({ domain: '' }).success, false)
  assert.equal(dnsVerifyRequestSchema.safeParse({ domain: 'invalid_domain_without_tld' }).success, false)
})

test('goLiveRequestSchema: enforces domain and boolean confirm flag', () => {
  // Valid confirm
  const valid = goLiveRequestSchema.safeParse({
    domain: 'gateways.global',
    confirm: true,
  })
  assert.equal(valid.success, true)

  // Missing confirm fails
  const missingConfirm = goLiveRequestSchema.safeParse({
    domain: 'gateways.global',
  })
  assert.equal(missingConfirm.success, false)

  // Non-boolean confirm fails
  const stringConfirm = goLiveRequestSchema.safeParse({
    domain: 'gateways.global',
    confirm: 'yes',
  })
  assert.equal(stringConfirm.success, false)
})

test('unsubscribeRequestSchema: enforces valid email and allows optional domain', () => {
  // Valid email
  const valid = unsubscribeRequestSchema.safeParse({
    email: 'user@example.com',
    domain: 'gateways.global',
  })
  assert.equal(valid.success, true)

  // Invalid email fails
  const invalidEmail = unsubscribeRequestSchema.safeParse({
    email: 'plainaddress',
  })
  assert.equal(invalidEmail.success, false)
})

// ============================================================================
// 2. Rate Limiting Unit Tests
// ============================================================================

test('checkMemoryRateLimit: allows up to limit and trips when exceeded', () => {
  const key = 'test-key-' + Date.now()
  const limit = 3
  const windowSeconds = 60

  const r1 = checkMemoryRateLimit(key, limit, windowSeconds)
  assert.equal(r1.allowed, true)
  assert.equal(r1.current, 1)

  const r2 = checkMemoryRateLimit(key, limit, windowSeconds)
  assert.equal(r2.allowed, true)
  assert.equal(r2.current, 2)

  const r3 = checkMemoryRateLimit(key, limit, windowSeconds)
  assert.equal(r3.allowed, true)
  assert.equal(r3.current, 3)

  // 4th call trips the limit
  const r4 = checkMemoryRateLimit(key, limit, windowSeconds)
  assert.equal(r4.allowed, false)
  assert.equal(r4.current, 4)
  assert.ok(r4.resetSeconds > 0)
})

test('checkRateLimit: generates 429 response with Retry-After header when limit exceeded', async () => {
  clearRateLimitMemoryStore()
  const identifier = 'user-test-429-' + Date.now()

  // ollama limit is 10/min
  for (let i = 0; i < 10; i++) {
    const res = await checkRateLimit('ollama', identifier)
    assert.equal(res.allowed, true)
    assert.equal(res.errorResponse, null)
  }

  // 11th call trips limit
  const tripped = await checkRateLimit('ollama', identifier)
  assert.equal(tripped.allowed, false)
  assert.ok(tripped.errorResponse !== null)
  assert.equal(tripped.errorResponse?.status, 429)

  const retryAfter = tripped.errorResponse?.headers.get('Retry-After')
  assert.ok(retryAfter && parseInt(retryAfter, 10) > 0)

  const json = await tripped.errorResponse?.json()
  assert.equal(json.error, 'Rate limit exceeded')
  assert.equal(json.code, 'RATE_LIMIT_EXCEEDED')
  assert.equal(json.limit, 10)
  assert.equal(json.windowSeconds, 60)
})

test('getClientIp: extracts IP from headers correctly', () => {
  const reqWithForwarded = new Request('http://localhost', {
    headers: { 'x-forwarded-for': '203.0.113.195, 70.41.3.18' },
  })
  assert.equal(getClientIp(reqWithForwarded), '203.0.113.195')

  const reqWithRealIp = new Request('http://localhost', {
    headers: { 'x-real-ip': '198.51.100.1' },
  })
  assert.equal(getClientIp(reqWithRealIp), '198.51.100.1')

  const reqDefault = new Request('http://localhost')
  assert.equal(getClientIp(reqDefault), '127.0.0.1')
})
