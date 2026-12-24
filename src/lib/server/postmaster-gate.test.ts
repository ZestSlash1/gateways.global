import { test } from 'node:test'
import assert from 'node:assert/strict'
import { postmasterLaunchIssue, type PostmasterReadinessEvaluation } from './postmaster-service'

test('launch is blocked only by real bad signals, not by missing/retired data', () => {
  const now = Date.now()
  const report: PostmasterReadinessEvaluation = { status: 'green', reputation: 'HIGH', spamRate: 0,
    headline: 'High', details: { lastUpdated: new Date(now).toISOString(), dmarcSuccessRate: 1 } }
  // A clean reading passes.
  assert.equal(postmasterLaunchIssue(report), null)
  // Google no longer publishes reputation and withholds spam rate at low volume,
  // so a stale reading, a blank spam rate, or UNKNOWN reputation must NOT block.
  assert.equal(postmasterLaunchIssue({ ...report,
    details: { lastUpdated: new Date(now - 15 * 86400000).toISOString(), dmarcSuccessRate: 1 } }), null)
  assert.equal(postmasterLaunchIssue({ ...report, spamRate: null }), null)
  assert.equal(postmasterLaunchIssue({ ...report, reputation: 'UNKNOWN' }), null)
  // No Postmaster data at all (new domain): allowed; other gates still apply.
  assert.equal(postmasterLaunchIssue({ ...report, reputation: 'UNKNOWN', spamRate: null,
    details: { lastUpdated: null, dmarcSuccessRate: null } }), null)
  // Real problems still block.
  assert.ok(postmasterLaunchIssue({ ...report, status: 'red', reason: 'spam 0.4%' }))
  assert.ok(postmasterLaunchIssue({ ...report, reputation: 'LOW' }))
  report.details.dmarcSuccessRate = 0.95
  assert.ok(postmasterLaunchIssue(report))
})
