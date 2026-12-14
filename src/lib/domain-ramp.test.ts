import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DOMAIN_RAMP,
  agingComplete,
  domainsToProbe,
  domainSendGate,
  grownCap,
  nextDomainCap,
  splitDomainCap,
  steppedBackCap,
  type DomainDay,
} from './domain-ramp'

const day = (over: Partial<DomainDay> = {}): DomainDay => ({
  sent: 20,
  bounces: 0,
  complaints: 0,
  inboxProbes: 0,
  spamProbes: 0,
  ...over,
})
const state = { dailyCap: 20, ceilingCap: 300, consecutiveCleanDays: 0 }

test('moderate schedule: 20/day growing 20% per clean day reaches 300 in about two weeks', () => {
  const caps: number[] = [DOMAIN_RAMP.startCap]
  while (caps[caps.length - 1] < DOMAIN_RAMP.ceilingCap) caps.push(grownCap(caps[caps.length - 1], DOMAIN_RAMP.ceilingCap))
  assert.equal(caps[0], 20)
  assert.equal(caps[caps.length - 1], 300)
  assert.ok(caps.length - 1 >= 13 && caps.length - 1 <= 16, `${caps.length - 1} clean days: ${caps.join(',')}`)
})

test('step back halves the cap but never below the start cap', () => {
  assert.equal(steppedBackCap(200), 100)
  assert.equal(steppedBackCap(30), DOMAIN_RAMP.startCap)
})

test('split rounds down so the shares never sum past the domain cap', () => {
  assert.equal(splitDomainCap(20, 5), 4)
  assert.equal(splitDomainCap(144, 5), 28)
  assert.equal(splitDomainCap(144, 0), 0)
  for (const [cap, n] of [[20, 15], [144, 15], [173, 7], [300, 9]]) {
    assert.ok(splitDomainCap(cap, n) * n <= cap, `${cap}/${n}`)
  }
})

test('aging completes after aging_days and not before', () => {
  const row = { aging_started_at: '2026-10-01T00:00:00Z', aging_days: 7 }
  assert.equal(agingComplete(row, new Date('2026-10-07T23:59:00Z')), false)
  assert.equal(agingComplete(row, new Date('2026-10-08T00:00:00Z')), true)
  assert.equal(agingComplete({ aging_started_at: null, aging_days: 7 }, new Date()), false)
})

test('send gate: only approved ramping/active domains with a cap may send cold mail', () => {
  const base = {
    domain: 'x.com', daily_cap: 20, ceiling_cap: 300, consecutive_clean_days: 0, aging_days: 7,
    aging_started_at: '2026-09-01', approved_at: '2026-09-02', last_advanced_on: null,
  }
  assert.equal(domainSendGate({ ...base, state: 'ramping' }).ok, true)
  assert.equal(domainSendGate({ ...base, state: 'active' }).ok, true)
  for (const s of ['onboarding', 'aging', 'resting', 'burned'] as const) assert.equal(domainSendGate({ ...base, state: s }).ok, false, s)
  assert.equal(domainSendGate({ ...base, state: 'ramping', approved_at: null }).ok, false)
  assert.equal(domainSendGate({ ...base, state: 'ramping', daily_cap: 0 }).ok, false)
})

// ---- nextDomainCap: invariants any sane policy must meet --------------------

test('nextDomainCap: a second clean inbox day in a row grows the cap', () => {
  const step = nextDomainCap({ ...state, consecutiveCleanDays: 1 }, day({ sent: 20, inboxProbes: 4 }))
  assert.equal(step.action, 'grow')
  assert.equal(step.dailyCap, grownCap(20, 300))
  assert.equal(step.consecutiveCleanDays, 2)
})

test('nextDomainCap: the first clean inbox day only starts the streak', () => {
  const step = nextDomainCap(state, day({ sent: 20, inboxProbes: 4 }))
  assert.equal(step.action, 'hold')
  assert.equal(step.dailyCap, 20)
  assert.equal(step.consecutiveCleanDays, 1)
})

test('nextDomainCap: no placement test in the inbox means no growth, without resetting the streak', () => {
  const step = nextDomainCap({ ...state, dailyCap: 60, consecutiveCleanDays: 3 }, day({ sent: 60 }))
  assert.equal(step.action, 'hold')
  assert.equal(step.dailyCap, 60)
  assert.equal(step.consecutiveCleanDays, 3)
  assert.match(step.reason, /inbox/)
})

test('nextDomainCap: a day with no sends never grows the cap (caps used to climb with no sending)', () => {
  const step = nextDomainCap({ ...state, dailyCap: 100 }, day({ sent: 0 }))
  assert.notEqual(step.action, 'grow')
  assert.ok(step.dailyCap <= 100)
})

test('nextDomainCap: never exceeds the ceiling', () => {
  const step = nextDomainCap({ dailyCap: 290, ceilingCap: 300, consecutiveCleanDays: 9 }, day({ sent: 290 }))
  assert.ok(step.dailyCap <= 300)
})

test('nextDomainCap: a spam complaint never grows the cap', () => {
  const step = nextDomainCap({ ...state, dailyCap: 100 }, day({ sent: 100, complaints: 1 }))
  assert.notEqual(step.action, 'grow')
  assert.ok(step.dailyCap <= 100)
})

test('nextDomainCap: a placement probe in spam never grows the cap', () => {
  const step = nextDomainCap({ ...state, dailyCap: 100 }, day({ sent: 100, spamProbes: 1, inboxProbes: 3 }))
  assert.notEqual(step.action, 'grow')
})

test('nextDomainCap: a heavy bounce/block day (like .com at ~20% 5.7.1) steps back or rests', () => {
  const step = nextDomainCap({ ...state, dailyCap: 144 }, day({ sent: 144, bounces: 29 }))
  assert.ok(step.action === 'step_back' || step.action === 'rest', step.action)
  assert.ok(step.dailyCap < 144)
  assert.equal(step.consecutiveCleanDays, 0)
})

test('nextDomainCap: always explains itself', () => {
  for (const d of [day(), day({ sent: 0 }), day({ bounces: 10 }), day({ complaints: 2 })]) {
    assert.ok(nextDomainCap(state, d).reason.length > 0)
  }
})

test('nextDomainCap thresholds: <3% grows, 3% steps back, 8% rests', () => {
  const at = (bounces: number) => nextDomainCap({ ...state, dailyCap: 100, consecutiveCleanDays: 1 }, day({ sent: 100, bounces, inboxProbes: 4 }))
  assert.equal(at(2).action, 'grow')
  assert.equal(at(3).action, 'step_back')
  assert.equal(at(3).dailyCap, 50)
  assert.equal(at(7).action, 'step_back')
  assert.equal(at(8).action, 'rest')
  assert.equal(at(8).dailyCap, 0)
})

test('nextDomainCap: tiny samples are not judged on rate (1 bounce in 5 is not a 20% emergency)', () => {
  const step = nextDomainCap(state, day({ sent: 5, bounces: 1 }))
  assert.equal(step.action, 'hold')
})

test('domainsToProbe: aging, ramping and active domains not yet tested today; resting ones stay silent', () => {
  const rows = [
    { domain: 'aging.com', state: 'aging' as const },
    { domain: 'ramp.com', state: 'ramping' as const },
    { domain: 'Done-Today.com', state: 'active' as const },
    { domain: 'rest.com', state: 'resting' as const },
    { domain: 'new.com', state: 'onboarding' as const },
  ]
  assert.deepEqual(domainsToProbe(rows, new Set(['done-today.com'])), ['aging.com', 'ramp.com'])
})
