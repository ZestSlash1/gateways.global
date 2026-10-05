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
  // Ignore
}

import test from 'node:test'
import assert from 'node:assert/strict'
import type { FleetAgentWithMailbox } from './fleet-service'

let calculatePacedDelays: typeof import('./fleet-service').calculatePacedDelays
let formatPersonaVariables: typeof import('./fleet-service').formatPersonaVariables
let filterActiveFleetPool: typeof import('./fleet-service').filterActiveFleetPool

test.before(async () => {
  const mod = await import('./fleet-service')
  calculatePacedDelays = mod.calculatePacedDelays
  formatPersonaVariables = mod.formatPersonaVariables
  filterActiveFleetPool = mod.filterActiveFleetPool
})

test('Fleet Service: calculatePacedDelays', async (t) => {
  await t.test('calculates correct delays for 1000 emails across 50 Dots over 10 hours', () => {
    const pacing = calculatePacedDelays({
      targetDailyVolume: 1000,
      activeDotCount: 50,
      daylightHours: 10,
    })

    // 1000 emails / 50 dots = 20 emails/dot/day
    assert.equal(pacing.emailsPerDotPerDay, 20)
    // 20 emails / 10 hours = 2 emails/dot/hour
    assert.equal(pacing.emailsPerDotPerHour, 2)
    // 3600 / 2 = 1800s average spacing per Dot
    assert.equal(pacing.averageIntervalSeconds, 1800)
    // Jitter window +/- 25%
    assert.ok(pacing.minDelaySeconds < 1800)
    assert.ok(pacing.maxDelaySeconds > 1800)
    assert.equal(pacing.maxPerHour, 2)
  })

  await t.test('calculates correct delays for 1000 emails across 100 Dots over 10 hours', () => {
    const pacing = calculatePacedDelays({
      targetDailyVolume: 1000,
      activeDotCount: 100,
      daylightHours: 10,
    })

    // 1000 emails / 100 dots = 10 emails/dot/day
    assert.equal(pacing.emailsPerDotPerDay, 10)
    // 10 emails / 10 hours = 1 email/dot/hour
    assert.equal(pacing.emailsPerDotPerHour, 1)
    // 3600 / 1 = 3600s spacing per Dot
    assert.equal(pacing.averageIntervalSeconds, 3600)
    assert.equal(pacing.maxPerHour, 1)
  })

  await t.test('handles zero or negative inputs safely without division by zero', () => {
    const pacing = calculatePacedDelays({
      targetDailyVolume: 0,
      activeDotCount: 0,
      daylightHours: 0,
    })

    assert.equal(pacing.emailsPerDotPerDay, 0)
    assert.equal(pacing.emailsPerDotPerHour, 0)
    assert.ok(pacing.averageIntervalSeconds >= 60)
  })
})

test('Fleet Service: formatPersonaVariables', () => {
  const agent: FleetAgentWithMailbox = {
    id: 'f1',
    dotId: 'dot-sarah',
    mailboxId: 'm1',
    email: 'sarah@getgatewaysglobal.com',
    displayName: 'Sarah Jenkins',
    title: 'Business Development Representative',
    signatureHtml: '<p>Best regards,<br><b>Sarah Jenkins</b><br>Gateways Global</p>',
    isActive: true,
    sentToday: 12,
    dailyLimit: 20,
    warmupStage: 'Day 5',
  }

  const vars = formatPersonaVariables(agent)

  assert.equal(vars.sender_name, 'Sarah Jenkins')
  assert.equal(vars.sender_title, 'Business Development Representative')
  assert.equal(vars.sender_email, 'sarah@getgatewaysglobal.com')
  assert.equal(vars.sender_signature, '<p>Best regards,<br><b>Sarah Jenkins</b><br>Gateways Global</p>')
})

test('Fleet Service: filterActiveFleetPool', () => {
  const agents: FleetAgentWithMailbox[] = [
    {
      id: 'f1',
      dotId: 'dot-1',
      mailboxId: 'm1',
      email: 'active1@example.com',
      displayName: 'Dot 1',
      isActive: true,
      sentToday: 5,
      dailyLimit: 20,
    },
    {
      id: 'f2',
      dotId: 'dot-2',
      mailboxId: 'm2',
      email: 'inactive@example.com',
      displayName: 'Dot 2',
      isActive: false,
      sentToday: 0,
      dailyLimit: 20,
    },
    {
      id: 'f3',
      dotId: 'dot-3',
      mailboxId: 'm3',
      email: 'capped@example.com',
      displayName: 'Dot 3',
      isActive: true,
      sentToday: 20,
      dailyLimit: 20,
    },
  ]

  const pool = filterActiveFleetPool(agents)
  assert.equal(pool.length, 1)
  assert.equal(pool[0].dotId, 'dot-1')
})

test('Fleet Service: Daytime Window and Dynamic Jitter', async (t) => {
  const { calculateDaytimeWindow, getRandomJitterDelay, calculatePacedDelays } = await import('./fleet-service')

  await t.test('detects daytime window inside business hours', () => {
    // 2:00 PM UTC = 14:00
    const fixedTime = new Date('2026-10-05T14:00:00Z')
    const window = calculateDaytimeWindow({
      timeZone: 'UTC',
      startHour: 9,
      endHour: 18,
      now: fixedTime,
    })

    assert.equal(window.isDaytime, true)
    assert.equal(window.currentHour, 14)
    assert.equal(window.secondsUntilWindowStart, 0)
  })

  await t.test('detects nighttime window and calculates seconds until window start', () => {
    // 3:30 AM UTC = 03:30
    const earlyMorning = new Date('2026-10-05T03:30:00Z')
    const window = calculateDaytimeWindow({
      timeZone: 'UTC',
      startHour: 9,
      endHour: 18,
      now: earlyMorning,
    })

    assert.equal(window.isDaytime, false)
    assert.equal(window.currentHour, 3)
    assert.ok(window.secondsUntilWindowStart > 0)
    // 3:30 to 9:00 is 5.5 hours = 19800 seconds
    assert.equal(window.secondsUntilWindowStart, 5 * 3600 + 30 * 60)
  })

  await t.test('incorporates timezone into calculatePacedDelays', () => {
    const fixedTime = new Date('2026-10-05T14:00:00Z')
    const pacing = calculatePacedDelays(
      {
        targetDailyVolume: 1000,
        activeDotCount: 50,
        timeZone: 'UTC',
      },
      fixedTime
    )

    assert.ok(pacing.daytimeWindow)
    assert.equal(pacing.daytimeWindow.isDaytime, true)
  })

  await t.test('getRandomJitterDelay returns value within jitter bounds', () => {
    const pacing = calculatePacedDelays({
      targetDailyVolume: 1000,
      activeDotCount: 50,
    })

    for (let i = 0; i < 50; i++) {
      const delay = getRandomJitterDelay(pacing)
      assert.ok(delay >= pacing.minDelaySeconds, `delay ${delay} < min ${pacing.minDelaySeconds}`)
      assert.ok(delay <= pacing.maxDelaySeconds, `delay ${delay} > max ${pacing.maxDelaySeconds}`)
    }
  })
})

test('Fleet Service: throttleFleetAgentReputation', async (t) => {
  const { throttleFleetAgentReputation } = await import('./fleet-service')

  // Mock client factory
  const makeMockDb = (initialMailbox: any, initialAgent: any) => {
    let mailbox = { ...initialMailbox }
    let agent = { ...initialAgent }
    const auditLogs: any[] = []

    const mockSupabase: any = {
      from: (table: string) => ({
        select: () => ({
          eq: (field: string, val: string) => ({
            maybeSingle: async () => ({
              data: table === 'mailboxes' ? (mailbox.email === val ? mailbox : null) : null,
              error: null,
            }),
          }),
        }),
        update: (payload: any) => ({
          eq: (field: string, val: string) => {
            if (table === 'mailboxes') Object.assign(mailbox, payload)
            if (table === 'fleet_agents') Object.assign(agent, payload)
            return { error: null }
          },
        }),
        insert: (payload: any) => {
          auditLogs.push(payload)
          return { error: null }
        },
      }),
      _getState: () => ({ mailbox, agent, auditLogs }),
    }

    return mockSupabase
  }

  await t.test('downscales daily limit by 50% on hard bounce', async () => {
    const mockDb = makeMockDb(
      { id: 'mb-1', email: 'bounce@example.com', daily_limit: 40, status: 'active' },
      { id: 'fa-1', mailbox_id: 'mb-1', is_active: true }
    )

    const result = await throttleFleetAgentReputation('bounce@example.com', 'hard_bounce', { client: mockDb })

    assert.equal(result.action, 'downscaled')
    assert.equal(result.oldLimit, 40)
    assert.equal(result.newLimit, 20)
    assert.equal(result.isActive, true)
    assert.equal(mockDb._getState().mailbox.daily_limit, 20)
  })

  await t.test('auto-rests mailbox and Dot persona on spam complaint', async () => {
    const mockDb = makeMockDb(
      { id: 'mb-2', email: 'complaint@example.com', daily_limit: 40, status: 'active' },
      { id: 'fa-2', mailbox_id: 'mb-2', is_active: true }
    )

    const result = await throttleFleetAgentReputation('complaint@example.com', 'complaint', { client: mockDb })

    assert.equal(result.action, 'rested')
    assert.equal(result.isActive, false)
    assert.equal(mockDb._getState().mailbox.status, 'resting')
    assert.equal(mockDb._getState().agent.is_active, false)
  })

  await t.test('marks agent resting if hard bounce drives limit to floor', async () => {
    const mockDb = makeMockDb(
      { id: 'mb-3', email: 'low@example.com', daily_limit: 8, status: 'active' },
      { id: 'fa-3', mailbox_id: 'mb-3', is_active: true }
    )

    const result = await throttleFleetAgentReputation('low@example.com', 'hard_bounce', { client: mockDb })

    assert.equal(result.action, 'rested')
    assert.equal(result.newLimit, 5)
    assert.equal(result.isActive, false)
    assert.equal(mockDb._getState().mailbox.status, 'resting')
    assert.equal(mockDb._getState().agent.is_active, false)
  })
})
