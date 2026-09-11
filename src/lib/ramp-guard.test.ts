import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getTodaysCap, checkSendAllowed } from './ramp-guard'

test('ramp-guard: getTodaysCap returns positive cap and rampDay', async () => {
  const domain = 'gateways.global'
  const result = await getTodaysCap(domain)

  assert.ok(result.cap > 0, 'Cap must be greater than 0')
  assert.ok(result.rampDay >= 1, 'Ramp day must be at least 1')
})

test('ramp-guard: requesting valid amount under the cap succeeds', async () => {
  const domain = 'gateways.global'
  const { cap } = await getTodaysCap(domain)

  // Requesting a small amount (e.g. 50 or 100) should be allowed
  const requestCount = 50
  const check = await checkSendAllowed(domain, requestCount)

  assert.equal(check.allowed, requestCount)
  assert.equal(check.blocked, 0)
  assert.equal(check.reason, undefined)
})

test('ramp-guard: requesting more than the cap blocks the excess', async () => {
  const domain = 'gateways.global'
  const { cap } = await getTodaysCap(domain)

  // Requesting double the cap
  const requestCount = cap * 2
  const check = await checkSendAllowed(domain, requestCount)

  assert.ok(check.allowed <= cap, 'Allowed count cannot exceed cap')
  assert.ok(check.blocked > 0, 'Blocked count must be greater than 0')
  assert.equal(check.allowed + check.blocked, requestCount)
  assert.ok(check.reason && check.reason.includes('exceeds'), 'Reason should describe the overflow')
})

test('ramp-guard: requesting when cap is already exhausted for today', async () => {
  const domain = 'gateways.global'
  const { cap } = await getTodaysCap(domain)

  // Requesting an amount that exhausts and exceeds the remaining cap
  const check = await checkSendAllowed(domain, cap * 3)

  assert.ok(check.allowed <= cap)
  assert.ok(check.blocked >= cap * 2)
  assert.ok(check.reason && (check.reason.includes('exceeds') || check.reason.includes('exhausted')))
})

test('ramp-guard: requesting 0 count returns 0 allowed and 0 blocked', async () => {
  const domain = 'gateways.global'
  const check = await checkSendAllowed(domain, 0)

  assert.equal(check.allowed, 0)
  assert.equal(check.blocked, 0)
  assert.equal(check.reason, undefined)
})

test('ramp-guard: handling massive requests safely', async () => {
  const domain = 'gateways.global'
  const check = await checkSendAllowed(domain, 1000000)

  assert.ok(check.blocked > 900000)
  assert.ok(check.reason && check.reason.length > 0)
})
