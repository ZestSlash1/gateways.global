import { getRegisteredDevices } from './device-store'

export interface BounceGuardNotificationPayload {
  campaignId: string | number
  campaignName: string
  bounceRate: number
  reason?: string
}

export type NotificationHook = (
  payload: BounceGuardNotificationPayload
) => Promise<void> | void

let testDispatchHook: NotificationHook | null = null

/** Test seam: intercept bounce guard notifications in unit tests. */
export function setNotificationDispatchHookForTests(
  hook: NotificationHook | null
): void {
  testDispatchHook = hook
}

/**
 * Notifies mobile operators when a campaign is automatically paused by Bounce Guard.
 * Dispatches to:
 * 1. An n8n / alert webhook (if N8N_BOUNCE_GUARD_WEBHOOK, BOUNCE_GUARD_WEBHOOK_URL, or MOBILE_ALERT_WEBHOOK is set)
 * 2. Expo Push Notification service for all registered mobile devices
 *
 * Modular, non-blocking, and fail-safe so webhook/push failures
 * do not interrupt the core circuit-breaker process.
 */
export async function notifyMobileOperatorsBounceGuard(
  payload: BounceGuardNotificationPayload
): Promise<{
  ok: boolean
  webhookSent?: boolean
  pushCount?: number
  error?: string
}> {
  try {
    if (testDispatchHook) {
      await testDispatchHook(payload)
      return { ok: true, webhookSent: true, pushCount: 1 }
    }

    console.warn(
      `[BounceGuard Notification] Campaign "${payload.campaignName}" (${payload.campaignId}) ` +
        `paused due to ${payload.reason || 'rate violation'} (bounce rate: ${payload.bounceRate}%).`
    )

    let webhookSent = false
    let pushCount = 0

    // 1. Dispatch to n8n webhook or custom alert webhook if configured
    const webhookUrl =
      process.env.N8N_BOUNCE_GUARD_WEBHOOK?.trim() ||
      process.env.BOUNCE_GUARD_WEBHOOK_URL?.trim() ||
      process.env.MOBILE_ALERT_WEBHOOK?.trim()

    if (webhookUrl) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'bounce_guard_alert',
            action: 'campaign_paused',
            campaignId: String(payload.campaignId),
            campaignName: payload.campaignName,
            bounceRate: payload.bounceRate,
            reason: payload.reason,
            timestamp: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(5000),
        })
        webhookSent = res.ok
      } catch (webhookErr) {
        console.error(
          '[BounceGuard Notification] Failed to trigger n8n alert webhook:',
          webhookErr instanceof Error ? webhookErr.message : String(webhookErr)
        )
      }
    }

    // 2. Dispatch to registered Expo push tokens
    const devices = getRegisteredDevices()
    const pushTokens = devices
      .map((d) => d.pushToken)
      .filter((t) => t && (t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken[')))

    if (pushTokens.length > 0) {
      const messages = pushTokens.map((token) => ({
        to: token,
        sound: 'default',
        title: '⚠️ Campaign Auto-Paused',
        body: `Campaign "${payload.campaignName}" paused (${payload.bounceRate}% bounce rate: ${payload.reason || 'Threshold exceeded'}).`,
        data: {
          type: 'bounce_guard_alert',
          campaignId: payload.campaignId,
          campaignName: payload.campaignName,
          bounceRate: payload.bounceRate,
          reason: payload.reason,
        },
        priority: 'high',
      }))

      try {
        const pushRes = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-Encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
          signal: AbortSignal.timeout(5000),
        })
        if (pushRes.ok) {
          pushCount = pushTokens.length
        }
      } catch (pushErr) {
        console.error(
          '[BounceGuard Notification] Failed to send Expo push notifications:',
          pushErr instanceof Error ? pushErr.message : String(pushErr)
        )
      }
    }

    return { ok: true, webhookSent, pushCount }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    console.error(
      '[BounceGuard Notification] Unexpected error in notifyMobileOperatorsBounceGuard:',
      errorMsg
    )
    return { ok: false, error: errorMsg }
  }
}
