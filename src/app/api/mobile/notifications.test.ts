import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  notifyMobileOperatorsBounceGuard,
  setNotificationDispatchHookForTests,
} from './notifications'
import { registerDevice, clearDeviceStoreForTests } from './device-store'

describe('Mobile Notifications Service', () => {
  beforeEach(() => {
    clearDeviceStoreForTests()
    setNotificationDispatchHookForTests(null)
  })

  afterEach(() => {
    setNotificationDispatchHookForTests(null)
  })

  it('formats and dispatches notification successfully without configured webhooks or devices', async () => {
    const res = await notifyMobileOperatorsBounceGuard({
      campaignId: 'c-test-1',
      campaignName: 'Product Launch Blast',
      bounceRate: 3.2,
      reason: 'bounce_rate_exceeded',
    })

    assert.strictEqual(res.ok, true)
    assert.strictEqual(res.webhookSent, false)
    assert.strictEqual(res.pushCount, 0)
  })

  it('dispatches to n8n webhook when N8N_BOUNCE_GUARD_WEBHOOK is configured', async () => {
    const prevWebhook = process.env.N8N_BOUNCE_GUARD_WEBHOOK
    let webhookPayload: any = null

    // Mock global fetch for the webhook call
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (url: any, init?: any) => {
      if (String(url).includes('n8n.example.com')) {
        webhookPayload = JSON.parse(init.body)
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      return originalFetch(url, init)
    }

    try {
      process.env.N8N_BOUNCE_GUARD_WEBHOOK = 'https://n8n.example.com/webhook/bounce-guard'

      const res = await notifyMobileOperatorsBounceGuard({
        campaignId: 'camp-999',
        campaignName: 'VIP Customer Update',
        bounceRate: 2.85,
        reason: 'bounce_rate_exceeded',
      })

      assert.strictEqual(res.ok, true)
      assert.strictEqual(res.webhookSent, true)
      assert.ok(webhookPayload)
      assert.strictEqual(webhookPayload.event, 'bounce_guard_alert')
      assert.strictEqual(webhookPayload.campaignId, 'camp-999')
      assert.strictEqual(webhookPayload.campaignName, 'VIP Customer Update')
      assert.strictEqual(webhookPayload.bounceRate, 2.85)
    } finally {
      if (prevWebhook !== undefined) {
        process.env.N8N_BOUNCE_GUARD_WEBHOOK = prevWebhook
      } else {
        delete process.env.N8N_BOUNCE_GUARD_WEBHOOK
      }
      globalThis.fetch = originalFetch
    }
  })

  it('dispatches Expo push notifications to registered devices', async () => {
    // Register test devices
    await registerDevice({
      userId: 'op-1',
      pushToken: 'ExponentPushToken[device-token-abc]',
      platform: 'ios',
    })

    let expoPayload: any = null
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (url: any, init?: any) => {
      if (String(url).includes('exp.host')) {
        expoPayload = JSON.parse(init.body)
        return new Response(JSON.stringify({ data: [{ status: 'ok' }] }), { status: 200 })
      }
      return originalFetch(url, init)
    }

    try {
      const res = await notifyMobileOperatorsBounceGuard({
        campaignId: 'camp-expo',
        campaignName: 'Morning Broadcast',
        bounceRate: 2.1,
        reason: 'bounce_rate_exceeded',
      })

      assert.strictEqual(res.ok, true)
      assert.strictEqual(res.pushCount, 1)
      assert.ok(Array.isArray(expoPayload))
      assert.strictEqual(expoPayload[0].to, 'ExponentPushToken[device-token-abc]')
      assert.ok(expoPayload[0].title.includes('Campaign Auto-Paused'))
      assert.ok(expoPayload[0].body.includes('Morning Broadcast'))
      assert.strictEqual(expoPayload[0].data.campaignId, 'camp-expo')
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
