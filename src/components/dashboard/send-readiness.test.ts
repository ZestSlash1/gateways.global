import { promises as dns } from 'node:dns'
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkBlacklists, clearBlacklistCache, MAJOR_RBL_PROVIDERS, DOMAIN_RBL_PROVIDERS } from '../../lib/blacklist-check'
import { evaluateSendReadiness } from '../../lib/readiness-check'

// Keeps the checks added with the layered view (PTR, bounce rate, placement)
// passing, so each test below isolates the one check it's about.
const PASSING_NEW_LAYERS = {
  simulatedPtrValid: true,
  simulatedBounceRatePercent: 0.5,
  simulatedPlacementPercent: 95,
  simulatedPostmasterReputation: 'HIGH' as const,
}

test('blacklist-check: checks IP lists per sending IP plus domain lists for a domain', async (t) => {
  clearBlacklistCache()
  const prev = process.env.SENDING_IPS
  const server = process.env.DNSBL_RESOLVER
  delete process.env.DNSBL_RESOLVER
  const hosts: string[] = []
  t.mock.method(dns, 'resolve4', async (host: string) => {
    hosts.push(host)
    throw Object.assign(new Error('No record'), { code: 'ENOTFOUND' })
  })
  process.env.SENDING_IPS = '198.51.100.1'
  try {
    const res = await checkBlacklists('gateways.global')
    assert.equal(typeof res.listed, 'boolean')
    assert.equal(res.incomplete, false)
    assert.deepEqual(hosts.sort(), [
      ...MAJOR_RBL_PROVIDERS.map(p => '1.100.51.198.' + p.zone),
      ...DOMAIN_RBL_PROVIDERS.map(p => 'gateways.global.' + p.zone),
    ].sort())
    assert.equal(res.listed, false)
    for (const provider of [...MAJOR_RBL_PROVIDERS, ...DOMAIN_RBL_PROVIDERS]) {
      assert.ok(res.listings.some((l) => l.list === provider.name), `missing ${provider.name}`)
    }
    // Domain lists are queried with the domain; IP lists never with the domain.
    assert.ok(res.listings.filter((l) => l.list === 'Spamhaus DBL').every((l) => l.target === 'gateways.global'))
    assert.ok(res.listings.filter((l) => l.list === 'Spamhaus ZEN').every((l) => l.target !== 'gateways.global'))
    assert.ok(!res.listings.some((l) => l.list === 'MXToolbox RBL'))
  } finally {
    if (server !== undefined) process.env.DNSBL_RESOLVER = server
    if (prev === undefined) delete process.env.SENDING_IPS
    else process.env.SENDING_IPS = prev
  }
})

test('blacklist-check: a failed lookup is reported as error, never clean', async (t) => {
  clearBlacklistCache()
  const prev = process.env.DNSBL_RESOLVER
  delete process.env.DNSBL_RESOLVER
  t.mock.method(dns, 'resolve4', async () => {
    throw Object.assign(new Error('Timed out'), { code: 'ETIMEOUT' })
  })
  try {
    const res = await checkBlacklists('198.51.100.7', { bypassCache: true })
    assert.equal(res.listed, false)
    assert.equal(res.incomplete, true)
    assert.ok(res.listings.every((l) => l.status === 'error'))
  } finally {
    if (prev === undefined) delete process.env.DNSBL_RESOLVER
    else process.env.DNSBL_RESOLVER = prev
  }
})

test('blacklist-check: accurately identifies simulated listed domain and lists', async () => {
  clearBlacklistCache()
  const res = await checkBlacklists('blacklisted.com')
  assert.equal(res.listed, true)
  assert.ok(res.listings.some((l) => l.status === 'listed'))
})

test('blacklist-check: caches results and respects bypassCache option', async () => {
  clearBlacklistCache()
  const res1 = await checkBlacklists('blacklisted.com')
  const res2 = await checkBlacklists('blacklisted.com')
  assert.deepEqual(res1, res2)

  const res3 = await checkBlacklists('blacklisted.com', {
    bypassCache: true,
    simulatedListedList: ['Spamhaus ZEN'],
  })
  assert.equal(res3.listed, true)
})

test('send-readiness: overall status is green when all 4 checks pass', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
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
    ...PASSING_NEW_LAYERS,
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
    ...PASSING_NEW_LAYERS,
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
  assert.ok(blacklistItem.reason && blacklistItem.reason.includes('Listed on Spamhaus ZEN'))
})

test('send-readiness: overall status is red when remaining send cap is exhausted (0 remaining)', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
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
    ...PASSING_NEW_LAYERS,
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
    ...PASSING_NEW_LAYERS,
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
    ...PASSING_NEW_LAYERS,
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

test('send-readiness: every check belongs to one of the four layers', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 0,
    simulatedSuppressionSyncAgeHours: 1,
  })
  const layers = new Set(result.items.map((i) => i.layer))
  assert.deepEqual([...layers].sort(), ['domain', 'infra', 'placement', 'sending'])
})

test('send-readiness: PTR mismatch blocks sending from the infra layer', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
    simulatedPtrValid: false,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 0,
    simulatedSuppressionSyncAgeHours: 1,
  })
  const ptr = result.items.find((i) => i.id === 'ptr')!
  assert.equal(ptr.layer, 'infra')
  assert.equal(ptr.status, 'red')
  assert.equal(result.status, 'red')
})

test('send-readiness: bounce rate warns at 1.5% and blocks above 2%', async () => {
  const base = {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 0,
    simulatedSuppressionSyncAgeHours: 1,
  }
  const at = async (pct: number | null) =>
    (await evaluateSendReadiness('gateways.global', { ...base, simulatedBounceRatePercent: pct })).items.find(
      (i) => i.id === 'bounce_rate'
    )!.status
  assert.equal(await at(null), 'green')
  assert.equal(await at(1.4), 'green')
  assert.equal(await at(1.5), 'yellow')
  assert.equal(await at(2.0), 'yellow')
  assert.equal(await at(2.1), 'red')
})

test('send-readiness: no seed inboxes is a warning, not a pass', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
    simulatedPlacementPercent: null,
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 0,
    simulatedSuppressionSyncAgeHours: 1,
  })
  const placement = result.items.find((i) => i.id === 'placement')!
  assert.equal(placement.status, 'yellow')
  assert.equal(result.status, 'yellow')
})

test('send-readiness: Google Postmaster Bad reputation blocks sending with red status', async () => {
  const result = await evaluateSendReadiness('gateways.global', {
    simulatedDnsValid: true,
    ...PASSING_NEW_LAYERS,
    simulatedPostmasterReputation: 'BAD',
    simulatedBlacklistListed: false,
    simulatedDailyCap: 2500,
    simulatedSentToday: 0,
    simulatedSuppressionSyncAgeHours: 1,
  })
  const postmasterItem = result.items.find((i) => i.id === 'postmaster')!
  assert.equal(postmasterItem.status, 'red')
  assert.equal(result.status, 'red')
  assert.match(postmasterItem.headline, /Bad reputation/i)
})
