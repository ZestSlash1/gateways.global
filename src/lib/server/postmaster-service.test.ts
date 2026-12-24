import { test } from 'node:test'
import assert from 'node:assert/strict'

// Stub server-only before loading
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

import {
  evaluatePostmasterReadiness,
  getDomainPostmasterData,
  recordPostmasterMetrics,
} from './postmaster-service'

test('Postmaster Service: evaluates gateways.global as UNKNOWN reputation with YELLOW readiness', async () => {
  const result = await evaluatePostmasterReadiness('gateways.global')
  assert.equal(result.reputation, 'UNKNOWN')
  assert.equal(result.status, 'yellow')
  assert.match(result.headline, /Insufficient data or pending verification/i)
})

test('Postmaster Service: evaluates BAD reputation as RED readiness', async () => {
  const result = await evaluatePostmasterReadiness('burned-test.com', 'BAD')
  assert.equal(result.reputation, 'BAD')
  assert.equal(result.status, 'red')
  assert.match(result.headline, /Bad reputation/i)
  assert.match(result.reason!, /Gmail classifies burned-test.com with Bad reputation/i)
})

test('Postmaster Service: evaluates HIGH and MEDIUM reputation as GREEN readiness', async () => {
  const highResult = await evaluatePostmasterReadiness('getgatewaysglobal.com', 'HIGH')
  assert.equal(highResult.status, 'green')
  assert.equal(highResult.headline, 'Google Postmaster: High reputation')

  const medResult = await evaluatePostmasterReadiness('getgatewaysglobal.net', 'MEDIUM')
  assert.equal(medResult.status, 'green')
  assert.equal(medResult.headline, 'Google Postmaster: Medium reputation')
})

test('Postmaster Service: evaluates LOW reputation as YELLOW warning', async () => {
  const lowResult = await evaluatePostmasterReadiness('test-domain.com', 'LOW')
  assert.equal(lowResult.status, 'yellow')
  assert.equal(lowResult.headline, 'Google Postmaster: Low reputation')
})

test('Postmaster Service: evaluates spam rate >= 0.3% as RED threshold breach', async () => {
  await recordPostmasterMetrics({
    domain: 'spammy-test.com',
    reputation: 'MEDIUM',
    userReportedSpamRate: 0.0035, // 0.35%
  })

  const result = await evaluatePostmasterReadiness('spammy-test.com')
  assert.equal(result.status, 'red')
  assert.match(result.headline, /exceeds 0.3% limit/i)
})

test('Postmaster Service: records and retrieves domain postmaster metrics', async () => {
  const record = await recordPostmasterMetrics({
    domain: 'custom-check.com',
    reputation: 'HIGH',
    userReportedSpamRate: 0.0005,
    spfSuccessRate: 1.0,
    dkimSuccessRate: 1.0,
    dmarcSuccessRate: 1.0,
    verificationTxt: 'google-site-verification=abc123xyz',
  })

  assert.equal(record.domain, 'custom-check.com')
  assert.equal(record.reputation, 'HIGH')

  const retrieved = await getDomainPostmasterData('custom-check.com')
  assert.equal(retrieved?.reputation, 'HIGH')
  assert.equal(retrieved?.verificationTxt, 'google-site-verification=abc123xyz')
})
