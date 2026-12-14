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
import { seedSendingDomainsForTesting } from '@/lib/sending-domains.fixture'
import {
  calculateDomainGrade,
  generateWeeklyDeliverabilityReview,
} from './deliverability-review'

test('calculateDomainGrade assigns F to resting or burned domains', () => {
  const gradeResting = calculateDomainGrade({
    isResting: true,
    postmasterReputation: 'HIGH',
    spamRatePercent: 0,
    bounceRatePercent: 0,
    inboxRatePercent: 100,
  })
  assert.equal(gradeResting, 'F')

  const gradeBadRep = calculateDomainGrade({
    isResting: false,
    postmasterReputation: 'BAD',
    spamRatePercent: 0.1,
    bounceRatePercent: 1.0,
    inboxRatePercent: 90,
  })
  assert.equal(gradeBadRep, 'F')
})

test('calculateDomainGrade assigns A to healthy senders', () => {
  const gradeHealthy = calculateDomainGrade({
    isResting: false,
    postmasterReputation: 'HIGH',
    spamRatePercent: 0.05,
    bounceRatePercent: 0.8,
    inboxRatePercent: 88.0,
  })
  assert.equal(gradeHealthy, 'A')
})

test('calculateDomainGrade flags elevated bounce or spam rates', () => {
  const gradeHighBounce = calculateDomainGrade({
    isResting: false,
    postmasterReputation: 'MEDIUM',
    spamRatePercent: 0.05,
    bounceRatePercent: 3.5, // > 3% -> F
    inboxRatePercent: 75.0,
  })
  assert.equal(gradeHighBounce, 'F')

  const gradeModerateBounce = calculateDomainGrade({
    isResting: false,
    postmasterReputation: 'MEDIUM',
    spamRatePercent: 0.05,
    bounceRatePercent: 2.4, // > 2% -> D
    inboxRatePercent: 75.0,
  })
  assert.equal(gradeModerateBounce, 'D')
})

test('generateWeeklyDeliverabilityReview compiles comprehensive multi-domain intelligence', async () => {
  seedSendingDomainsForTesting()
  const review = await generateWeeklyDeliverabilityReview(7)

  assert.ok(review.generatedAt)
  assert.equal(review.periodDays, 7)
  assert.ok(['A', 'B', 'C', 'D', 'F'].includes(review.overallHealthGrade))
  assert.ok(review.domains.length >= 3)

  // Verify gateways.global is identified as resting
  const restingDomain = review.domains.find((d) => d.domain === 'gateways.global')
  assert.ok(restingDomain)
  assert.equal(restingDomain?.state, 'resting')
  assert.equal(restingDomain?.healthGrade, 'F')
  assert.match(restingDomain?.primaryRecommendation || '', /resting/)

  // Verify active domains
  const activeDomain = review.domains.find((d) => d.domain === 'getgatewaysglobal.com')
  assert.ok(activeDomain)
  assert.equal(activeDomain?.state, 'active')

  // Verify action items and transport recommendations
  assert.ok(review.actionItems.length > 0)
  assert.equal(review.transportRecommendation.currentModel, 'self_hosted_mailcow')
  assert.equal(review.transportRecommendation.recommendedModel, 'hybrid_gws_m365_cold_plus_mailcow_control')
  assert.ok(review.transportRecommendation.reasoning.includes('Google Workspace'))
})
