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
  finishedDayCounts,
  _resetWarmupStateForTesting,
  _getWarmupStateForTesting,
  _getAuditLogsForTesting,
  WARMUP_START_CAP,
  WARMUP_TARGET_CAP,
  WARMUP_FLOOR_CAP,
  _setSendingDomainsForTesting,
} from './warmup-guard'
import type { SendingDomainRecord } from './domain-ramp'

beforeEach(() => {
  _resetWarmupStateForTesting()
  _setSendingDomainsForTesting()
})

test('cold ramp: +20% per clean day (at least +5) from 20 up to the 150 target', () => {
  const walk: number[] = [WARMUP_START_CAP]
  let cap = WARMUP_START_CAP
  for (let day = 1; cap < WARMUP_TARGET_CAP; day++) {
    const step = calculateAdaptiveRamp({
      daily_cap: cap,
      target_cap: WARMUP_TARGET_CAP,
      sent_yesterday: cap,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      consecutive_clean_days: day - 1,
      ramp_day: day,
    })
    assert.equal(step.is_rollback, false)
    assert.equal(step.new_ramp_day, day + 1)
    cap = step.new_cap
    walk.push(cap)
  }
  assert.deepEqual(walk, [20, 25, 30, 36, 43, 52, 62, 74, 89, 107, 128, 150])
})

test('cold ramp: never exceeds the target cap', () => {
  const step = calculateAdaptiveRamp({
    daily_cap: 140,
    target_cap: 150,
    sent_yesterday: 140,
    bounces_yesterday: 0,
    complaints_yesterday: 0,
    consecutive_clean_days: 10,
    ramp_day: 11,
  })
  assert.equal(step.new_cap, 150)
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

test('B.1a rollback floor: never drops below the 10/day floor', () => {
  const result = calculateAdaptiveRamp({
    daily_cap: 12,
    target_cap: 25000,
    sent_yesterday: 12,
    bounces_yesterday: 3,
    complaints_yesterday: 0,
    consecutive_clean_days: 1,
    ramp_day: 2,
  })

  assert.equal(result.is_rollback, true)
  assert.equal(result.new_cap, WARMUP_FLOOR_CAP, '12 * 0.5 = 6, but floor is 10')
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
  assert.equal(results[0].new_cap, 300)
  assert.equal(results[0].ramp_day, 2)
  assert.equal(results[0].action, 'warmup_advance')
  assert.equal(results[0].is_rollback, false)

  // Verify recorded state in store
  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.daily_cap, 300)
  assert.equal(stored?.ramp_day, 2)
  assert.equal(stored?.sent_today, 0)
  assert.equal(stored?.sent_yesterday, 250)
  assert.equal(stored?.bounces_yesterday, 1)

  // Verify audit log row created
  const auditLogs = _getAuditLogsForTesting()
  assert.equal(auditLogs.length, 1)
  assert.equal(auditLogs[0].action, 'warmup_advance')
  assert.equal(auditLogs[0].detail.new_cap, 300)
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

test('calculateStepBackRamp: steps back along the same curve the ramp climbs', () => {
  // Day 5 cap 43 -> Day 4 cap 36
  const back1 = calculateStepBackRamp({
    daily_cap: 43,
    ramp_day: 5,
  })
  assert.equal(back1.new_ramp_day, 4)
  assert.equal(back1.new_cap, 36)

  // Day 2 cap 25 -> Day 1 cap 20 (the start cap)
  const back2 = calculateStepBackRamp({
    daily_cap: 25,
    ramp_day: 2,
  })
  assert.equal(back2.new_ramp_day, 1)
  assert.equal(back2.new_cap, WARMUP_START_CAP)

  // Day 1 clamp: cannot step below Day 1
  const backFloor = calculateStepBackRamp({
    daily_cap: 20,
    ramp_day: 1,
  })
  assert.equal(backFloor.new_ramp_day, 1)
  assert.equal(backFloor.new_cap, 20)

  // Explicit target day: jump from Day 5 to Day 2
  const jumpBack = calculateStepBackRamp({
    daily_cap: 43,
    ramp_day: 5,
    target_day: 2,
  })
  assert.equal(jumpBack.new_ramp_day, 2)
  assert.equal(jumpBack.new_cap, 25)
})

test('warmup-guard: stepBackDailyWarmup rolls back stored mailbox record and writes audit log', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-14T00:00:00Z',
      ramp_day: 5,
      daily_cap: 43,
      target_cap: 25000,
      sent_today: 100,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 36,
      consecutive_clean_days: 4,
      last_sent_date: '2026-09-19',
    },
  ])

  const results = await stepBackDailyWarmup(mailbox, undefined, '2026-09-19')
  assert.equal(results.length, 1)
  assert.equal(results[0].action, 'warmup_step_back')
  assert.equal(results[0].old_ramp_day, 5)
  assert.equal(results[0].new_ramp_day, 4)
  assert.equal(results[0].new_cap, 36)

  const stored = _getWarmupStateForTesting(mailbox)
  assert.equal(stored?.ramp_day, 4)
  assert.equal(stored?.daily_cap, 36)
  assert.equal(stored?.sent_today, 0, 'Resets sent_today for the rolled back day')

  // Verify audit log
  const auditLogs = _getAuditLogsForTesting()
  const stepBackLog = auditLogs.find((l) => l.action === 'warmup_step_back')
  assert.ok(stepBackLog, 'Audit log must record warmup_step_back')
  assert.equal(stepBackLog?.detail?.mailbox, mailbox)
  assert.equal(stepBackLog?.detail?.new_ramp_day, 4)
})


test('warmup-guard: a day without sends holds the cap instead of re-using the previous day', async () => {
  const mailbox = 'hello@getgatewaysglobal.com'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-23T00:00:00Z',
      ramp_day: 2,
      daily_cap: 25,
      target_cap: 150,
      // Sent 20 cleanly the day before; nothing since.
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      sent_yesterday: 20,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      consecutive_clean_days: 1,
      last_sent_date: '2026-09-24',
    },
  ])

  const [result] = await advanceDailyWarmup(mailbox, '2026-09-25')
  assert.equal(result.action, 'warmup_hold')
  assert.equal(result.new_cap, 25, 'no sends yesterday, so the cap must not grow')
  assert.equal(_getWarmupStateForTesting(mailbox)?.sent_yesterday, 0)
})

test('warmup-guard: a resting mailbox is not rolled back every night for one old bad day', async () => {
  const mailbox = 'dispatch@gateways.global'
  _resetWarmupStateForTesting([
    {
      mailbox,
      started_at: '2026-09-16T00:00:00Z',
      ramp_day: 1,
      daily_cap: 20,
      target_cap: 150,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      sent_yesterday: 50,
      bounces_yesterday: 1200,
      complaints_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: '2026-09-23',
    },
  ])

  const [result] = await advanceDailyWarmup(mailbox, '2026-09-24')
  assert.equal(result.is_rollback, false)
  assert.equal(result.new_cap, 20)
})

test('finishedDayCounts: a row already rolled today reports its *_yesterday values', () => {
  const counts = finishedDayCounts(
    {
      sent_today: 3,
      bounces_today: 0,
      complaints_today: 0,
      sent_yesterday: 40,
      bounces_yesterday: 1,
      complaints_yesterday: 0,
      last_sent_date: '2026-09-24',
    },
    '2026-09-24'
  )
  assert.deepEqual(counts, { sent: 40, bounces: 1, complaints: 0, alreadyRolled: true })
})

test('warmup-guard: domainMaxDaily limits combined sends across multiple mailboxes on same domain', async () => {
  const { checkWarmupAllowed, _resetWarmupStateForTesting } = require('./warmup-guard')
  _resetWarmupStateForTesting([
    {
      mailbox: 'hello@getgatewaysglobal.com',
      started_at: '2026-09-23T00:00:00Z',
      ramp_day: 5,
      daily_cap: 100,
      target_cap: 150,
      sent_today: 80,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 80,
      consecutive_clean_days: 4,
      last_sent_date: new Date().toISOString().slice(0, 10),
    },
    {
      mailbox: 'team@getgatewaysglobal.com',
      started_at: '2026-09-23T00:00:00Z',
      ramp_day: 5,
      daily_cap: 100,
      target_cap: 150,
      sent_today: 50,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 50,
      consecutive_clean_days: 4,
      last_sent_date: new Date().toISOString().slice(0, 10),
    },
  ])

  // Total sent today across getgatewaysglobal.com = 80 + 50 = 130
  // If domainMaxDaily is 144, remaining domain allowance is 144 - 130 = 14
  // When team@ requests 20, only 14 should be allowed!
  const res = await checkWarmupAllowed('team@getgatewaysglobal.com', 20, undefined, {
    domainMaxDaily: 144,
  })
  assert.equal(res.allowed, 14)
  assert.equal(res.blocked, 6)
  assert.equal(res.remaining, 14)
})


const domainRow = (over: Partial<SendingDomainRecord> & { domain: string }): SendingDomainRecord => ({
  state: 'ramping',
  daily_cap: 100,
  ceiling_cap: 300,
  consecutive_clean_days: 0,
  aging_days: 7,
  aging_started_at: '2026-09-01T00:00:00Z',
  approved_at: '2026-09-02T00:00:00Z',
  last_advanced_on: null,
  ...over,
})

test('domain gate: campaign sends from a resting domain are refused, probes and test sends are not', async () => {
  _setSendingDomainsForTesting([domainRow({ domain: 'gateways.global', state: 'resting', daily_cap: 0 })])
  const cold = await checkWarmupAllowed('outreach@gateways.global', 10, '2026-10-03')
  assert.equal(cold.allowed, 0)
  assert.equal(cold.domainBlocked, true)
  assert.match(cold.reason!, /resting/)

  const probe = await checkWarmupAllowed('outreach@gateways.global', 1, '2026-10-03', { purpose: 'probe' })
  assert.equal(probe.allowed, 1)
  const testSend = await checkWarmupAllowed('outreach@gateways.global', 1, '2026-10-03', { purpose: 'test' })
  assert.equal(testSend.allowed, 1)
})

test('domain gate: an unregistered domain is refused once a registry exists', async () => {
  _setSendingDomainsForTesting([domainRow({ domain: 'getgatewaysglobal.net' })])
  const res = await checkWarmupAllowed('hello@brand-new-domain.com', 5, '2026-10-03')
  assert.equal(res.allowed, 0)
  assert.equal(res.domainBlocked, true)
  assert.match(res.reason!, /not a registered sending domain/)
})

test('domain gate: aging and unapproved domains are refused with a reason that says why', async () => {
  _setSendingDomainsForTesting([
    domainRow({ domain: 'aging-approved.com', state: 'aging' }),
    domainRow({ domain: 'aging-unapproved.com', state: 'aging', approved_at: null }),
    domainRow({ domain: 'ramping-unapproved.com', state: 'ramping', approved_at: null }),
  ])
  assert.match((await checkWarmupAllowed('a@aging-approved.com', 1, '2026-10-03')).reason!, /starts after 7 days/)
  assert.match((await checkWarmupAllowed('a@aging-unapproved.com', 1, '2026-10-03')).reason!, /needs approval/)
  assert.match((await checkWarmupAllowed('a@ramping-unapproved.com', 1, '2026-10-03')).reason!, /not been approved/)
})

test('domain gate: the sending_domains daily cap limits the domain total even with no options passed (blast worker path)', async () => {
  const today = '2026-10-03'
  _resetWarmupStateForTesting(
    ['a', 'b', 'c'].map((local) => ({
      mailbox: `${local}@getgatewaysglobal.net`,
      started_at: '2026-09-23T00:00:00Z',
      ramp_day: 10,
      daily_cap: 25,
      target_cap: 150,
      sent_today: 20,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: today,
    }))
  )
  _setSendingDomainsForTesting([domainRow({ domain: 'getgatewaysglobal.net', daily_cap: 64 })])
  // 3 x 20 = 60 sent; domain cap 64 leaves 4 although the mailbox itself has 5 left.
  const res = await checkWarmupAllowed('a@getgatewaysglobal.net', 5, today)
  assert.equal(res.allowed, 4)
  assert.equal(res.blocked, 1)
})
