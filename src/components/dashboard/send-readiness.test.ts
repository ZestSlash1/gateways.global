import test from 'node:test'
import assert from 'node:assert/strict'
import { checkBlacklists, clearBlacklistCache, MAJOR_RBL_PROVIDERS } from '../../lib/blacklist-check'
import { evaluateSendReadiness } from '../../lib/readiness-check'

test('blacklist-check: returns clean status and all 4 RBL lists in default environment', async () => {
  clearBlacklistCache()
  const res = await checkBlacklists('gateways.global')
  assert.equal(typeof res.listed, 'boolean')
  assert.equal(res.listed, false)
  assert.equal(res.listings.length, MAJOR_RBL_PROVIDERS.length)
  assert.ok(res.listings.some((l) => l.list === 'Spamhaus ZEN'))
  assert.ok(res.listings.some((l) => l.list === 'MXToolbox RBL'))
  assert.ok(res.listings.some((l) => l.list === 'Barracuda BRBL'))
  assert.ok(res.listings.some((l) => l.list === 'SpamCop SCBL'))
})

test('blacklist-check: accurately identifies simulated listed domain and lists', async () => {
  clearBlacklistCache()
  const res = await checkBlacklists('blacklisted.com')
  assert.equal(res.listed, true)
  assert.ok(res.listings.some((l) => l.status === 'listed'))
})

test('blacklist-check: caches results and respects bypassCache option', async () => {
  clearBlacklistCache()
  const res1 = await checkBlacklists('test-domain.io')
  const res2 = await checkBlacklists('test-domain.io')
  assert.deepEqual(res1, res2)

  const res3 = await checkBlacklists('test-domain.io', {
    bypassCache: true,
    simulatedListedList: ['Spamhaus ZEN'],
  })
  assert.equal(res3.listed, true)
})

test('send-readiness: overall status is green when all 4 checks pass', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 500, // 2000 remaining, 20% used
    simulatedSuppressionSyncAgeHours: 2, // 2 hours ago
  })

  assert.equal(result.status, 'green')
  assert.equal(result.headline, 'Ready to Send')
  assert.ok(result.items.every((item) => item.status === 'green'))
  assert.equal(result.metrics.remainingCap, 2000)
  assert.equal(result.metrics.usagePercent, 20)
})

test('send-readiness: overall status is red when DNS verification fails', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: false,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 100,
    simulatedSuppressionSyncAgeHours: 1,
  })

  assert.equal(result.status, 'red')
  assert.equal(result.headline, 'Dispatch Blocked')
  const dnsItem = result.items.find((i) => i.id === 'dns')
  assert.ok(dnsItem)
  assert.equal(dnsItem.status, 'red')
  assert.ok(dnsItem.reason && dnsItem.reason.includes('DNS verification failed'))
  assert.ok(result.summary.toLowerCase().includes('dns'))
})

test('send-readiness: overall status is red when domain is blacklisted', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: true,
    simulatedBlacklistDetails: 'Listed on Spamhaus SBL',
    simulatedDailyCap: 2500,
    simulatedSentToday: 100,
    simulatedSuppressionSyncAgeHours: 1,
  })

  assert.equal(result.status, 'red')
  assert.equal(result.headline, 'Dispatch Blocked')
  const blacklistItem = result.items.find((i) => i.id === 'blacklist')
  assert.ok(blacklistItem)
  assert.equal(blacklistItem.status, 'red')
  assert.ok(blacklistItem.reason && blacklistItem.reason.includes('reputation blocklists'))
})

test('send-readiness: overall status is red when remaining send cap is exhausted (0 remaining)', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 2500, // 0 remaining
    simulatedSuppressionSyncAgeHours: 1,
  })

  assert.equal(result.status, 'red')
  assert.equal(result.headline, 'Dispatch Blocked')
  const capItem = result.items.find((i) => i.id === 'send_cap')
  assert.ok(capItem)
  assert.equal(capItem.status, 'red')
  assert.equal(result.metrics.remainingCap, 0)
  assert.ok(capItem.reason && capItem.reason.includes('exhausted'))
})

test('send-readiness: overall status is red when suppression list sync is stale (>24h)', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 200,
    simulatedSuppressionSyncAgeHours: 28, // >24h stale
  })

  assert.equal(result.status, 'red')
  assert.equal(result.headline, 'Dispatch Blocked')
  const syncItem = result.items.find((i) => i.id === 'suppression_sync')
  assert.ok(syncItem)
  assert.equal(syncItem.status, 'red')
  assert.ok(syncItem.reason && syncItem.reason.includes('>24h threshold'))
})

test('send-readiness: overall status is yellow warning when cap is approaching threshold (>=80%)', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 2100, // 84% utilized
    simulatedSuppressionSyncAgeHours: 3,
  })

  assert.equal(result.status, 'yellow')
  assert.equal(result.headline, 'Warning / Degraded')
  const capItem = result.items.find((i) => i.id === 'send_cap')
  assert.ok(capItem)
  assert.equal(capItem.status, 'yellow')
  assert.ok(capItem.reason && capItem.reason.includes('84% utilized'))
})

test('send-readiness: overall status is yellow warning when suppression sync is delayed (18-24h)', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 500,
    simulatedSuppressionSyncAgeHours: 20, // 20 hours ago
  })

  assert.equal(result.status, 'yellow')
  assert.equal(result.headline, 'Warning / Degraded')
  const syncItem = result.items.find((i) => i.id === 'suppression_sync')
  assert.ok(syncItem)
  assert.equal(syncItem.status, 'yellow')
  assert.ok(syncItem.reason && syncItem.reason.includes('approaching 24h threshold'))
})
