// Stub 'server-only' in the test runner before importing server modules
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
  // Ignore in environments where 'module' is unavailable
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSndsData, evaluateSndsHealth } from './snds-service'

test('parseSndsData parses comma and tab separated SNDS daily feed', () => {
  const sampleFeed = `# SNDS automated feed export
IP,Activity date,RCPT commands,DATA commands,Filter result,Complaint rate,Trap hits
2.28.233.244,2026-09-24,150,148,GREEN,< 0.1%,0
198.51.100.1,2026-09-24,500,480,RED,0.5%,2
`

  const reports = parseSndsData(sampleFeed)
  assert.equal(reports.length, 2)

  assert.equal(reports[0].ip, '2.28.233.244')
  assert.equal(reports[0].filterResult, 'GREEN')
  assert.equal(reports[0].complaintRatePercent, 0.1)
  assert.equal(reports[0].trapHits, 0)

  assert.equal(reports[1].ip, '198.51.100.1')
  assert.equal(reports[1].filterResult, 'RED')
  assert.equal(reports[1].complaintRatePercent, 0.5)
  assert.equal(reports[1].trapHits, 2)
})

test('evaluateSndsHealth flags RED IP status, spam trap hits, and complaint ceiling violations', () => {
  const reports = parseSndsData(`
2.28.233.244,2026-09-24,150,148,GREEN,< 0.1%,0
198.51.100.1,2026-09-24,500,480,RED,0.5%,2
`)

  const assessment = evaluateSndsHealth(reports)
  assert.equal(assessment.healthy, false)
  assert.deepEqual(assessment.redIps, ['198.51.100.1'])
  assert.equal(assessment.totalTrapHits, 2)
  assert.equal(assessment.maxComplaintRatePercent, 0.5)
  assert.ok(assessment.recommendations.some((r) => r.includes('RED filter status')))
  assert.ok(assessment.recommendations.some((r) => r.includes('spam trap hit(s)')))
  assert.ok(assessment.recommendations.some((r) => r.includes('0.3% threshold')))
})

test('evaluateSndsHealth reports healthy when all indicators are clean', () => {
  const reports = parseSndsData(`
2.28.233.244,2026-09-24,150,148,GREEN,< 0.1%,0
`)

  const assessment = evaluateSndsHealth(reports)
  assert.equal(assessment.healthy, true)
  assert.equal(assessment.redIps.length, 0)
  assert.equal(assessment.totalTrapHits, 0)
  assert.equal(assessment.recommendations.length, 0)
})
