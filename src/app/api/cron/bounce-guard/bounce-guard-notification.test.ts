import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import {
  notifyMobileOperatorsBounceGuard,
  setNotificationDispatchHookForTests,
  type BounceGuardNotificationPayload,
} from '@/app/api/mobile/notifications'
import { GET, POST } from './route'

describe('Bounce Guard Mobile Notification Hook', () => {
  const dispatchedAlerts: BounceGuardNotificationPayload[] = []

  beforeEach(() => {
    dispatchedAlerts.length = 0
    setNotificationDispatchHookForTests((payload) => {
      dispatchedAlerts.push(payload)
    })
  })

  afterEach(() => {
    setNotificationDispatchHookForTests(null)
  })

  it('notifies mobile operators directly via notifyMobileOperatorsBounceGuard', async () => {
    const res = await notifyMobileOperatorsBounceGuard({
      campaignId: 'camp-123',
      campaignName: 'Test High Bounce Blast',
      bounceRate: 4.5,
      reason: 'bounce_rate_exceeded',
    })

    assert.strictEqual(res.ok, true)
    assert.strictEqual(dispatchedAlerts.length, 1)
    assert.strictEqual(dispatchedAlerts[0].campaignId, 'camp-123')
    assert.strictEqual(dispatchedAlerts[0].campaignName, 'Test High Bounce Blast')
    assert.strictEqual(dispatchedAlerts[0].bounceRate, 4.5)
    assert.strictEqual(dispatchedAlerts[0].reason, 'bounce_rate_exceeded')
  })

  it('triggers notification hook when /api/cron/bounce-guard trips and pauses mock campaigns', async () => {
    const req = new NextRequest(
      'http://localhost:3000/api/cron/bounce-guard?mock=trip',
      {
        headers: {
          'x-test-role': 'admin',
        },
      }
    )

    const res = await GET(req)
    assert.strictEqual(res.status, 200)
    const data = await res.json()
    assert.ok(data.campaignsPaused > 0)

    // Verify notification hook was called for paused campaigns
    assert.ok(dispatchedAlerts.length >= 2, 'Should have notified for each tripped campaign')
    const firstAlert = dispatchedAlerts.find((a) => a.campaignName.includes('High Bounce'))
    assert.ok(firstAlert, 'High bounce campaign notification should be recorded')
    assert.strictEqual(firstAlert?.reason, 'bounce_rate_exceeded')
  })

  it('handles notification dispatch failure gracefully without crashing', async () => {
    setNotificationDispatchHookForTests(() => {
      throw new Error('Simulated network failure in n8n/Expo push')
    })

    const res = await notifyMobileOperatorsBounceGuard({
      campaignId: 'camp-error',
      campaignName: 'Fault Tolerance Test',
      bounceRate: 5.0,
      reason: 'bounce_rate_exceeded',
    })

    // Must not throw, returns ok: false or error handled
    assert.strictEqual(typeof res.ok, 'boolean')
  })

  it('never trips or pauses campaigns with 0 sends or under 10 sends', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/bounce-guard', {
      method: 'POST',
      headers: {
        'x-test-role': 'admin',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        mockCampaigns: [
          {
            id: 881,
            name: 'Brand New Launch 0 Sends',
            sent: 0,
            bounces: 0,
            complaints: 0,
            status: 'running',
          },
          {
            id: 882,
            name: 'Early Stage Campaign Few Sends',
            sent: 5,
            bounces: 1,
            complaints: 1,
            status: 'running',
          },
        ],
      }),
    })

    const res = await POST(req)
    assert.strictEqual(res.status, 200)
    const data = await res.json()
    assert.strictEqual(data.campaignsPaused, 0)
    assert.strictEqual(data.evaluations.length, 2)
    assert.strictEqual(data.evaluations[0].tripped, false)
    assert.strictEqual(data.evaluations[1].tripped, false)
    assert.strictEqual(dispatchedAlerts.length, 0)
  })
})
