import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  getTodaysWarmupCap,
  checkWarmupAllowed,
  recordWarmupSent,
  recordBounceOrComplaint,
  advanceDailyWarmup,
  stepBackDailyWarmup,
  calculateAdaptiveRamp,
  calculateStepBackRamp,
  _resetWarmupStateForTesting,
  _getWarmupStateForTesting,
  _getAuditLogsForTesting,
} from './warmup-guard'

beforeEach(() => {
  _resetWarmupStateForTesting()
})

test('B.1a ramp math: growth tapers through adaptive brackets up to target cap', () => {
  // Bracket 1: daily_cap < 2000 -> growth = 2.0
  const step1 = calculateAdaptiveRamp({
    daily_cap: 250,
    target_cap: 25000,
    sent_yesterday: 250,
    bounces_yesterday: 1, // 0.4% < 2%
    complaints_yesterday: 0,
    consecutive_clean_days: 0,
    ramp_day: 1,
  })
  assert.equal(step1.new_cap, 500, '250 * 2.0 = 500')
  assert.equal(step1.new_ramp_day, 2)
  assert.equal(step1.new_consecutive_clean_days, 1)
  assert.equal(step1.is_rollback, false)

  const step2 = calculateAdaptiveRamp({
    daily_cap: 1000,
    target_cap: 25000,
    sent_yesterday: 1000,
    bounces_yesterday: 5,
    complaints_yesterday: 0,
    consecutive_clean_days: 2,
    ramp_day: 3,
  })
  assert.equal(step2.new_cap, 2000, '1000 * 2.0 = 2000')

  // Bracket 2: daily_cap < 8000 -> growth = 1.5
  const step3 = calculateAdaptiveRamp({
    daily_cap: 2000,
    target_cap: 25000,
    sent_yesterday: 2000,
    bounces_yesterday: 10,
    complaints_yesterday: 0,
    consecutive_clean_days: 3,
    ramp_day: 4,
  })
  assert.equal(step3.new_cap, 3000, '2000 * 1.5 = 3000')

  const step4 = calculateAdaptiveRamp({
    daily_cap: 4500,
    target_cap: 25000,
    sent_yesterday: 4500,
    bounces_yesterday: 15,
    complaints_yesterday: 1,
    consecutive_clean_days: 5,
    ramp_day: 6,
  })
  assert.equal(step4.new_cap, 6750, '4500 * 1.5 = 6750')

  // Bracket 3: daily_cap < 15000 -> growth = 1.3
  const step5 = calculateAdaptiveRamp({
    daily_cap: 10000,
    target_cap: 25000,
    sent_yesterday: 10000,
    bounces_yesterday: 50,
    complaints_yesterday: 1,
    consecutive_clean_days: 7,
    ramp_day: 8,
  })
  assert.equal(step5.new_cap, 13000, '10000 * 1.3 = 13000')

  // Bracket 4: daily_cap >= 15000 -> growth = 1.15, bounded by target_cap 25000
  const step6 = calculateAdaptiveRamp({
    daily_cap: 22000,
    target_cap: 25000,
    sent_yesterday: 22000,
    bounces_yesterday: 80,
    complaints_yesterday: 2,
    consecutive_clean_days: 10,
    ramp_day: 11,
  })
  assert.equal(step6.new_cap, 25000, 'min(22000 * 1.15 = 25300, 25000) = 25000')
})

test('B.1a ramp math: holds cap when sent_yesterday is 0 (first day or skipped)', () => {
  const result = calculateAdaptiveRamp({
    daily_cap: 500,
    target_cap: 25000,
    sent_yesterday: 0,
    bounces_yesterday: 0,
    complaints_yesterday: 0,
    consecutive_clean_days: 2,
    ramp_day: 2,
  })
  assert.equal(result.new_cap, 500, 'Cap should hold at 500')
  assert.equal(result.new_ramp_day, 3)
  assert.equal(result.is_rollback, false)
})

test('B.1a rollback: rolls back to 50% cap and resets clean streak when bounce rate exceeds 2%', () => {
  // 30 bounces out of 1000 sent = 3.0% > 2.0%
  const result = calculateAdaptiveRamp({
    daily_cap: 2000,
    target_cap: 25000,
    sent_yesterday: 1000,
    bounces_yesterday: 30,
    complaints_yesterday: 0,
    consecutive_clean_days: 4,
    ramp_day: 5,
  })

  assert.equal(result.is_rollback, true)
  assert.equal(result.new_cap, 1000, '2000 halved to 1000')
  assert.equal(result.new_consecutive_clean_days, 0, 'Clean days streak reset to 0')
  assert.ok(result.rollback_reason && result.rollback_reason.includes('Bounce rate breach'))
})

test('B.1a rollback: rolls back to 50% cap when complaint rate exceeds 0.1%', () => {
  // 3 complaints out of 1000 sent = 0.3% > 0.1%
  const result = calculateAdaptiveRamp({
    daily_cap: 1000,
    target_cap: 25000,
    sent_yesterday: 1000,
    bounces_yesterday: 5,
    complaints_yesterday: 3,
    consecutive_clean_days: 3,
    ramp_day: 4,
  })

  assert.equal(result.is_rollback, true)
  assert.equal(result.new_cap, 500, '1000 halved to 500')
  assert.equal(result.new_consecutive_clean_days, 0)
  assert.ok(result.rollback_reason && result.rollback_reason.includes('Spam complaint breach'))
})

test('B.1a rollback floor: never drops below 50 minimum', () => {
  const result = calculateAdaptiveRamp({
    daily_cap: 80,
    target_cap: 25000,
    sent_yesterday: 80,
    bounces_yesterday: 10,
    complaints_yesterday: 0,
    consecutive_clean_days: 1,
    ramp_day: 2,
  })

  assert.equal(result.is_rollback, true)
  assert.equal(result.new_cap, 50, '80 * 0.5 = 40, but floor is 50')
})

test('warmup-guard: requesting valid amount under the day cap succeeds', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 1,
      daily_cap: 250,
      target_cap: 25000,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-18',
    },
  ])

  const result = await checkWarmupAllowed(mailbox, 150, '2026-09-18')
  assert.equal(result.allowed, 150)
  assert.equal(result.blocked, 0)
  assert.equal(result.remaining, 250)
  assert.equal(result.reason, undefined)
})

test('warmup-guard: requesting more than the day cap blocks the excess without silent truncation', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 1,
      daily_cap: 250,
      target_cap: 25000,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-18',
    },
  ])

  // Request 850 leads when cap is 250
  const result = await checkWarmupAllowed(mailbox, 850, '2026-09-18')
  assert.equal(result.allowed, 250)
  assert.equal(result.blocked, 600)
  assert.ok(result.reason && result.reason.includes('Only 250 of 850 can send today'))
  assert.ok(result.reason.includes('remainder of 600 queued for tomorrow'))
})

test('warmup-guard: requesting after the cap is exhausted blocks all sends', async () => {
  const mailbox = 'payments@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-18T00:00:00Z',
      ramp_day: 2,
      daily_cap: 250,
      target_cap: 25000,
      sent_today: 250,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-18',
    },
  ])

  const result = await checkWarmupAllowed(mailbox, 10, '2026-09-18')
  assert.equal(result.allowed, 0)
  assert.equal(result.blocked, 10)
  assert.ok(result.reason && result.reason.includes('completely exhausted'))
})

test('warmup-guard: advanceDailyWarmup executes adaptive ramp and records audit logs', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 1,
      daily_cap: 250,
      target_cap: 25000,
      sent_today: 250,
      bounces_today: 1, // 0.4% bounce rate
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-17',
    },
  ])

  const results = await advanceDailyWarmup(mailbox, '2026-09-18')
  assert.equal(results.length, 1)
  assert.equal(results[0].old_cap, 250)
  assert.equal(results[0].new_cap, 500)
  assert.equal(results[0].ramp_day, 2)
  assert.equal(results[0].action, 'warmup_advance')
  assert.equal(results[0].is_rollback, false)

  // Verify recorded state in store
  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.daily_cap, 500)
  assert.equal(stored?.ramp_day, 2)
  assert.equal(stored?.sent_today, 0)
  assert.equal(stored?.sent_yesterday, 250)
  assert.equal(stored?.bounces_yesterday, 1)

  // Verify audit log row created
  const auditLogs = _getAuditLogsForTesting()
  assert.equal(auditLogs.length, 1)
  assert.equal(auditLogs[0].action, 'warmup_advance')
  assert.equal(auditLogs[0].detail.new_cap, 500)
})

test('warmup-guard: advanceDailyWarmup triggers rollback when bounces breached', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 3,
      daily_cap: 1000,
      target_cap: 25000,
      sent_today: 1000,
      bounces_today: 35, // 3.5% bounce rate > 2%
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 2,
      last_sent_date: '2026-09-17',
    },
  ])

  const results = await advanceDailyWarmup(mailbox, '2026-09-18')
  assert.equal(results.length, 1)
  assert.equal(results[0].is_rollback, true)
  assert.equal(results[0].action, 'warmup_rollback')
  assert.equal(results[0].new_cap, 500, 'Cap halved from 1000 to 500')

  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.daily_cap, 500)
  assert.equal(stored?.consecutive_clean_days, 0)

  const auditLogs = _getAuditLogsForTesting()
  assert.equal(auditLogs.length, 1)
  assert.equal(auditLogs[0].action, 'warmup_rollback')
  assert.ok(auditLogs[0].detail.reason)
})

test('warmup-guard: two mailboxes warm up independently without interfering with each other', async () => {
  const mailboxA = 'dispatch@gateways.global'
  const mailboxB = 'payments@gateways.global'

  _resetWarmupStateForTesting([
    {
      mailbox: mailboxA,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 1,
      daily_cap: 250,
      target_cap: 25000,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-18',
    },
    {
      mailbox: mailboxB,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 3,
      daily_cap: 1000,
      target_cap: 25000,
      sent_today: 200,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 2,
      last_sent_date: '2026-09-18',
    },
  ])

  // Mailbox A checks
  const checkA = await checkWarmupAllowed(mailboxA, 250, '2026-09-18')
  assert.equal(checkA.allowed, 250)
  assert.equal(checkA.blocked, 0)

  // Send 200 emails from Mailbox A
  await recordWarmupSent(mailboxA, 200, '2026-09-18')
  await recordBounceOrComplaint(mailboxA, 'bounce', '2026-09-18')

  // Check Mailbox A remaining
  const checkAAfter = await checkWarmupAllowed(mailboxA, 100, '2026-09-18')
  assert.equal(checkAAfter.allowed, 50)
  assert.equal(checkAAfter.blocked, 50)

  // Mailbox B should be completely unaffected
  const checkB = await checkWarmupAllowed(mailboxB, 500, '2026-09-18')
  assert.equal(checkB.allowed, 500, 'Mailbox B has 800 remaining (1000 - 200), so 500 allowed')
  assert.equal(checkB.blocked, 0)

  // Mailbox B records sent
  await recordWarmupSent(mailboxB, 500, '2026-09-18')
  const checkBAfter = await checkWarmupAllowed(mailboxB, 400, '2026-09-18')
  assert.equal(checkBAfter.allowed, 300)
  assert.equal(checkBAfter.blocked, 100)

  // State inspection confirms isolation
  const stateA = _getWarmupStateForTesting(mailboxA)
  const stateB = _getWarmupStateForTesting(mailboxB)
  assert.equal(stateA?.sent_today, 200)
  assert.equal(stateA?.bounces_today, 1)
  assert.equal(stateB?.sent_today, 700)
  assert.equal(stateB?.bounces_today, 0)
})

test('calculateStepBackRamp: correctly steps back 1 day and scales down daily cap', () => {
  // Day 5 cap 2625 -> Day 4 cap 1750
  const back1 = calculateStepBackRamp({
    daily_cap: 2625,
    ramp_day: 5,
  })
  assert.equal(back1.new_ramp_day, 4)
  assert.equal(back1.new_cap, 1750)

  // Day 2 cap 500 -> Day 1 cap 250
  const back2 = calculateStepBackRamp({
    daily_cap: 500,
    ramp_day: 2,
  })
  assert.equal(back2.new_ramp_day, 1)
  assert.equal(back2.new_cap, 250)

  // Day 1 clamp: cannot step below Day 1, cap never drops below 50 floor
  const backFloor = calculateStepBackRamp({
    daily_cap: 250,
    ramp_day: 1,
  })
  assert.equal(backFloor.new_ramp_day, 1)
  assert.equal(backFloor.new_cap, 250)

  // Explicit target day: jump from Day 5 to Day 2
  const jumpBack = calculateStepBackRamp({
    daily_cap: 2625,
    ramp_day: 5,
    target_day: 2,
  })
  assert.equal(jumpBack.new_ramp_day, 2)
  assert.equal(jumpBack.new_cap, 500)
})

test('warmup-guard: stepBackDailyWarmup rolls back stored mailbox record and writes audit log', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-14T00:00:00Z',
      ramp_day: 5,
      daily_cap: 2625,
      target_cap: 25000,
      sent_today: 100,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 1750,
      consecutive_clean_days: 4,
      last_sent_date: '2026-09-19',
    },
  ])

  const results = await stepBackDailyWarmup(mailbox, undefined, '2026-09-19')
  assert.equal(results.length, 1)
  assert.equal(results[0].action, 'warmup_step_back')
  assert.equal(results[0].old_ramp_day, 5)
  assert.equal(results[0].new_ramp_day, 4)
  assert.equal(results[0].new_cap, 1750)

  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.ramp_day, 4)
  assert.equal(stored?.daily_cap, 1750)
  assert.equal(stored?.sent_today, 0, 'Resets sent_today for the rolled back day')

  // Verify audit log
  const auditLogs = _getAuditLogsForTesting()
  const stepBackLog = auditLogs.find((l) => l.action === 'warmup_step_back')
  assert.ok(stepBackLog, 'Audit log must record warmup_step_back')
  assert.equal(stepBackLog?.detail?.mailbox, mailbox)
  assert.equal(stepBackLog?.detail?.new_ramp_day, 4)
})

