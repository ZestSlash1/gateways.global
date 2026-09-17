import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  getTodaysWarmupCap,
  checkWarmupAllowed,
  recordWarmupSent,
  _resetWarmupStateForTesting,
  _getWarmupStateForTesting,
  WARMUP_RAMP_SCHEDULE,
  getCapForRampDay,
} from './warmup-guard'

beforeEach(() => {
  _resetWarmupStateForTesting()
})

test('warmup-guard: schedule caps match deliverability ramp specification', () => {
  assert.equal(getCapForRampDay(1), 20)
  assert.equal(getCapForRampDay(2), 20)
  assert.equal(getCapForRampDay(3), 50)
  assert.equal(getCapForRampDay(4), 50)
  assert.equal(getCapForRampDay(5), 100)
  assert.equal(getCapForRampDay(7), 100)
  assert.equal(getCapForRampDay(8), 200)
  assert.equal(getCapForRampDay(10), 200)
  assert.equal(getCapForRampDay(11), 500)
  assert.equal(getCapForRampDay(14), 1000)
  assert.equal(getCapForRampDay(15), 1500)
  assert.equal(getCapForRampDay(20), 8000)
  assert.equal(getCapForRampDay(23), 20000)
  assert.equal(getCapForRampDay(25), 30000)
  assert.equal(getCapForRampDay(30), 30000)
})

test('warmup-guard: requesting valid amount under the day cap succeeds', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 1,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: '2026-09-18',
    },
  ])

  const result = await checkWarmupAllowed(mailbox, 15, '2026-09-18')
  assert.equal(result.allowed, 15)
  assert.equal(result.blocked, 0)
  assert.equal(result.reason, undefined)
})

test('warmup-guard: requesting more than the day cap blocks the excess', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 1,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: '2026-09-18',
    },
  ])

  // Request 850 leads when cap is 20
  const result = await checkWarmupAllowed(mailbox, 850, '2026-09-18')
  assert.equal(result.allowed, 20)
  assert.equal(result.blocked, 830)
  assert.ok(result.reason && result.reason.includes('Only 20 of 850 can send today'))
  assert.ok(result.reason.includes('remainder of 830 queued for tomorrow'))
})

test('warmup-guard: requesting after the cap is exhausted blocks all sends', async () => {
  const mailbox = 'payments@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 2,
      daily_cap: 20,
      sent_today: 20,
      last_sent_date: '2026-09-18',
    },
  ])

  const result = await checkWarmupAllowed(mailbox, 5, '2026-09-18')
  assert.equal(result.allowed, 0)
  assert.equal(result.blocked, 5)
  assert.ok(result.reason && result.reason.includes('completely exhausted'))
})

test('warmup-guard: ramp-day advances correctly across a day-boundary when mail was sent', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 2,
      daily_cap: 20,
      sent_today: 18,
      last_sent_date: '2026-09-17',
    },
  ])

  // On new date 2026-09-18:
  const status = await getTodaysWarmupCap(mailbox, '2026-09-18')
  assert.equal(status.rampDay, 3, 'Ramp day should advance from 2 to 3')
  assert.equal(status.cap, 50, 'Daily cap should increase to Day 3 cap (50)')
  assert.equal(status.sentToday, 0, 'Sent today counter must reset to 0')

  // Verify recorded state in store
  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.ramp_day, 3)
  assert.equal(stored?.sent_today, 0)
  assert.equal(stored?.daily_cap, 50)
})

test('warmup-guard: ramp-day does NOT advance across a day-boundary if zero mail was sent', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 2,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: '2026-09-17',
    },
  ])

  // On new date 2026-09-18 with 0 sent on previous day:
  const status = await getTodaysWarmupCap(mailbox, '2026-09-18')
  assert.equal(status.rampDay, 2, 'Ramp day remains 2 because no sends took place')
  assert.equal(status.cap, 20, 'Daily cap remains 20')
  assert.equal(status.sentToday, 0)
})

test('warmup-guard: two mailboxes warm up independently without interfering with each other', async () => {
  const mailboxA = 'dispatch@gateways.global'
  const mailboxB = 'payments@gateways.global'

  _resetWarmupStateForTesting([
    {
      mailbox: mailboxA,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 1,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: '2026-09-18',
    },
    {
      mailbox: mailboxB,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 3,
      daily_cap: 50,
      sent_today: 10,
      last_sent_date: '2026-09-18',
    },
  ])

  // Mailbox A checks
  const checkA = await checkWarmupAllowed(mailboxA, 25, '2026-09-18')
  assert.equal(checkA.allowed, 20)
  assert.equal(checkA.blocked, 5)

  // Send 15 emails from Mailbox A
  await recordWarmupSent(mailboxA, 15, '2026-09-18')

  // Check Mailbox A remaining
  const checkAAfter = await checkWarmupAllowed(mailboxA, 10, '2026-09-18')
  assert.equal(checkAAfter.allowed, 5)
  assert.equal(checkAAfter.blocked, 5)

  // Mailbox B should be completely unaffected
  const checkB = await checkWarmupAllowed(mailboxB, 30, '2026-09-18')
  assert.equal(checkB.allowed, 30, 'Mailbox B has 40 remaining (50 - 10), so 30 allowed')
  assert.equal(checkB.blocked, 0)

  // Send 35 emails from Mailbox B
  await recordWarmupSent(mailboxB, 35, '2026-09-18')

  // Mailbox B now has 45 sent out of 50
  const checkBAfter = await checkWarmupAllowed(mailboxB, 10, '2026-09-18')
  assert.equal(checkBAfter.allowed, 5)
  assert.equal(checkBAfter.blocked, 5)

  // Verify Mailbox A still has 15 sent out of 20
  const checkAFinal = await checkWarmupAllowed(mailboxA, 5, '2026-09-18')
  assert.equal(checkAFinal.allowed, 5)
  assert.equal(checkAFinal.blocked, 0)
})
