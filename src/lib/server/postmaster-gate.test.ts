import { test } from 'node:test'
import assert from 'node:assert/strict'
import { postmasterLaunchIssue, type PostmasterReadinessEvaluation } from './postmaster-service'

test('launch checks require current measured alignment as well as reputation', () => {
  const now = Date.now()
  const report: PostmasterReadinessEvaluation = { status: 'green', reputation: 'HIGH', spamRate: 0,
    headline: 'High', details: { lastUpdated: new Date(now).toISOString(), dmarcSuccessRate: 1 } }
  assert.equal(postmasterLaunchIssue(report, now), null)
  assert.ok(postmasterLaunchIssue(report, now + 15 * 86400000))
  assert.ok(postmasterLaunchIssue({ ...report, spamRate: null }, now))
  assert.ok(postmasterLaunchIssue({ ...report, reputation: 'UNKNOWN' }, now))
  report.details.dmarcSuccessRate = 0.95
  assert.ok(postmasterLaunchIssue(report, now))
})
