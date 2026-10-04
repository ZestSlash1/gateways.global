import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculatePacedDelays,
  formatPersonaVariables,
  filterActiveFleetPool,
  type FleetAgentWithMailbox,
} from './fleet-service'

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
