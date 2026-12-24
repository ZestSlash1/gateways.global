import { test, describe, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { getSendWindow, sendWindowAllowance, SEND_WINDOW } from './send-window'

describe('send-window', () => {
  const originalEnv = process.env.BYPASS_SEND_WINDOW

  beforeEach(() => {
    delete process.env.BYPASS_SEND_WINDOW
  })

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.BYPASS_SEND_WINDOW = originalEnv
    } else {
      delete process.env.BYPASS_SEND_WINDOW
    }
  })

  test('normal behavior outside US business hours returns closed window and 0 allowance', () => {
    // Sunday at 05:00 UTC
    const sunday = new Date('2026-10-04T05:00:00.000Z')
    const window = getSendWindow(sunday)
    assert.strictEqual(window.open, false)

    const allowance = sendWindowAllowance({ cap: 50, sentToday: 0, now: sunday })
    assert.strictEqual(allowance, 0)
  })

  test('BYPASS_SEND_WINDOW=true opens window with elapsedFraction=1 and grants allowance', () => {
    process.env.BYPASS_SEND_WINDOW = 'true'
    const sunday = new Date('2026-10-04T05:00:00.000Z')
    const window = getSendWindow(sunday)
    assert.strictEqual(window.open, true)
    assert.strictEqual(window.elapsedFraction, 1)

    const allowance = sendWindowAllowance({ cap: 50, sentToday: 0, now: sunday })
    assert.strictEqual(allowance, SEND_WINDOW.maxPerTick)
  })

  test('bypassSendWindow option opens window and grants allowance even if env var is not set', () => {
    const sunday = new Date('2026-10-04T05:00:00.000Z')
    const window = getSendWindow(sunday, { bypassSendWindow: true })
    assert.strictEqual(window.open, true)
    assert.strictEqual(window.elapsedFraction, 1)

    const allowance = sendWindowAllowance({ cap: 50, sentToday: 0, now: sunday, bypassSendWindow: true })
    assert.strictEqual(allowance, SEND_WINDOW.maxPerTick)
  })

  test('allowance respects sentToday against cap when bypassed', () => {
    process.env.BYPASS_SEND_WINDOW = 'true'
    // cap = 5, sentToday = 4 -> remaining is 1 (less than maxPerTick 2)
    const allowance = sendWindowAllowance({ cap: 5, sentToday: 4 })
    assert.strictEqual(allowance, 1)

    // cap = 5, sentToday = 5 -> remaining is 0
    const zeroAllowance = sendWindowAllowance({ cap: 5, sentToday: 5 })
    assert.strictEqual(zeroAllowance, 0)
  })
})
