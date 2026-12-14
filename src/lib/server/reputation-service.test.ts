import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateCompositeReputationScore,
  getReputationStatus,
} from '@/lib/server/reputation-service'

describe('Phase 4.4: Reputation Service & Composite Scoring', () => {
  describe('calculateCompositeReputationScore', () => {
    it('has no score (null) with zero sends and a clean IP', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 0,
        complaintRate: 0,
        ipListed: false,
        totalSent: 0,
      })
      assert.strictEqual(score, null)
      assert.strictEqual(getReputationStatus(score, false), 'No sends')
      assert.strictEqual(getReputationStatus(score, true), 'Listed')
    })

    it('returns perfect 100 for clean IP and low bounce/complaint rates', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 0.5,
        complaintRate: 0.02,
        ipListed: false,
        totalSent: 1500,
      })
      assert.strictEqual(score, 100)
    })

    it('applies severe penalty when IP is listed on DNSBL', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 0.5,
        complaintRate: 0.02,
        ipListed: true,
        totalSent: 1500,
      })
      // 100 - 45 = 55
      assert.strictEqual(score, 55)
    })

    it('applies bounce rate penalty when exceeding 2.0% threshold', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 3.5, // 1.5% excess * 6 = 9 point deduction
        complaintRate: 0.02,
        ipListed: false,
        totalSent: 1000,
      })
      assert.strictEqual(score, 91)
    })

    it('applies complaint rate penalty when exceeding 0.1% threshold', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 1.0,
        complaintRate: 0.2, // 0.1% excess * 100 = 10 point deduction
        ipListed: false,
        totalSent: 2000,
      })
      assert.strictEqual(score, 90)
    })

    it('clamps score between 0 and 100 under extreme penalties', () => {
      const score = calculateCompositeReputationScore({
        bounceRate: 15.0,
        complaintRate: 2.0,
        ipListed: true,
        totalSent: 1000,
      })
      assert.ok(score !== null && score >= 0 && score <= 100)
    })
  })

  describe('getReputationStatus', () => {
    it('returns "Listed" if any IP is blacklisted regardless of score', () => {
      assert.strictEqual(getReputationStatus(95, true), 'Listed')
      assert.strictEqual(getReputationStatus(40, true), 'Listed')
    })

    it('returns "Good" for clean IP with score >= 75', () => {
      assert.strictEqual(getReputationStatus(95, false), 'Good')
      assert.strictEqual(getReputationStatus(75, false), 'Good')
    })

    it('returns "Needs Attention" for clean IP with score < 75', () => {
      assert.strictEqual(getReputationStatus(74.9, false), 'Needs Attention')
      assert.strictEqual(getReputationStatus(60, false), 'Needs Attention')
    })
  })
})
