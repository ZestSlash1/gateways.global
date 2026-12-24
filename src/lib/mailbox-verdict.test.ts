import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isFreshCheck, isSendableVerdict, UNCHECKABLE_STATUSES } from './mailbox-verdict'

test('only a confirmed mailbox is sendable', () => {
  assert.equal(isSendableVerdict('deliverable'), true)
  for (const v of ['undeliverable', 'risky', 'unknown'] as const) assert.equal(isSendableVerdict(v), false, v)
})

test('Yahoo-hosted and refused checks are "uncheckable", a deferral is not', () => {
  assert.equal(UNCHECKABLE_STATUSES.has('yahoo_hosted'), true)
  assert.equal(UNCHECKABLE_STATUSES.has('not_checkable'), true)
  assert.equal(UNCHECKABLE_STATUSES.has('smtp_421'), false)
})

test('verdicts expire: 30 days for answers, 24 hours for unknown', () => {
  const now = Date.parse('2026-12-14T00:00:00Z')
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()
  assert.equal(isFreshCheck({ verdict: 'deliverable', checkedAt: daysAgo(29) }, now), true)
  assert.equal(isFreshCheck({ verdict: 'deliverable', checkedAt: daysAgo(31) }, now), false)
  assert.equal(isFreshCheck({ verdict: 'unknown', checkedAt: daysAgo(0.5) }, now), true)
  assert.equal(isFreshCheck({ verdict: 'unknown', checkedAt: daysAgo(2) }, now), false)
})
