import test, { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateMissionMetrics,
  isAuditWindowElapsed,
  determineMissionTransition,
  type MissionMetrics,
} from './fleet-mission-service'

describe('Fleet Mission Service', () => {
  describe('calculateMissionMetrics', () => {
    it('returns perfect 100% metrics when no sends have occurred yet', () => {
      const metrics = calculateMissionMetrics(0, 0, 0)
      assert.equal(metrics.sent, 0)
      assert.equal(metrics.delivered, 0)
      assert.equal(metrics.bounced, 0)
      assert.equal(metrics.complaints, 0)
      assert.equal(metrics.deliverabilityRate, 100)
      assert.equal(metrics.bounceRate, 0)
      assert.equal(metrics.complaintRate, 0)
      assert.equal(metrics.estimatedInboxing, 100)
    })

    it('calculates deliverability, bounce, complaint, and estimated inboxing accurately', () => {
      // 100 sent, 2 bounced, 0 complaints
      const metrics = calculateMissionMetrics(100, 2, 0)
      assert.equal(metrics.sent, 100)
      assert.equal(metrics.delivered, 98)
      assert.equal(metrics.bounced, 2)
      assert.equal(metrics.complaints, 0)
      assert.equal(metrics.deliverabilityRate, 98.0)
      assert.equal(metrics.bounceRate, 2.0)
      assert.equal(metrics.complaintRate, 0.0)
      // 100 - (2.0 * 2) - (0.0 * 10) = 96
      assert.equal(metrics.estimatedInboxing, 96)
    })

    it('clamps estimated inboxing between 0 and 100 under heavy bounce/complaint penalties', () => {
      // 100 sent, 40 bounced, 10 complaints
      const metrics = calculateMissionMetrics(100, 40, 10)
      assert.equal(metrics.sent, 100)
      assert.equal(metrics.delivered, 60)
      assert.equal(metrics.bounceRate, 40.0)
      assert.equal(metrics.complaintRate, 10.0)
      // 100 - (40 * 2) - (10 * 10) = 100 - 80 - 100 = -80 -> clamped to 0
      assert.equal(metrics.estimatedInboxing, 0)
    })
  })

  describe('isAuditWindowElapsed', () => {
    it('returns false when audit has not started or timestamp is invalid', () => {
      assert.equal(isAuditWindowElapsed(null), false)
      assert.equal(isAuditWindowElapsed(undefined), false)
      assert.equal(isAuditWindowElapsed('invalid-date'), false)
    })

    it('returns false when cooldown period (15 minutes) is not yet reached', () => {
      const now = new Date('2026-10-05T12:15:00.000Z')
      const auditStartedAt = new Date('2026-10-05T12:05:00.000Z') // 10 minutes ago
      assert.equal(isAuditWindowElapsed(auditStartedAt, 15, now), false)
    })

    it('returns true once 15-minute cooldown period has elapsed', () => {
      const now = new Date('2026-10-05T12:20:00.000Z')
      const auditStartedAt = new Date('2026-10-05T12:05:00.000Z') // Exactly 15 minutes ago
      assert.equal(isAuditWindowElapsed(auditStartedAt, 15, now), true)

      const wayPast = new Date('2026-10-05T11:00:00.000Z') // 80 minutes ago
      assert.equal(isAuditWindowElapsed(wayPast, 15, now), true)
    })
  })

  describe('determineMissionTransition', () => {
    it('transitions to auditing when sent count reaches target quota', () => {
      const mission = {
        sent_count: 99,
        target_lead_count: 100,
        status: 'running' as const,
      }
      const transition = determineMissionTransition(mission, 'sent')
      assert.equal(transition.newStatus, 'auditing')
      assert.equal(transition.shouldStartAudit, true)
    })

    it('maintains running status when quota is not yet met', () => {
      const mission = {
        sent_count: 50,
        target_lead_count: 100,
        status: 'running' as const,
      }
      const transition = determineMissionTransition(mission, 'sent')
      assert.equal(transition.newStatus, 'running')
      assert.equal(transition.shouldStartAudit, false)
    })

    it('does not alter status if mission was already paused or completed', () => {
      const mission = {
        sent_count: 100,
        target_lead_count: 100,
        status: 'paused' as const,
      }
      const transition = determineMissionTransition(mission, 'sent')
      assert.equal(transition.newStatus, 'paused')
      assert.equal(transition.shouldStartAudit, false)
    })
  })
})
