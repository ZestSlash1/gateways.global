import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  handleTelegramCommand,
  verifyTelegramSender,
  formatTelegramStatus,
  type TelegramContext,
} from './telegram-bot'

const mockContext: TelegramContext = {
  adminChatId: '123456789',
  getFleetStatus: async () => ({
    sentToday: 420,
    dailyTarget: 1000,
    activeMailboxes: 16,
    activeDots: 16,
    runningCampaigns: 2,
    bounceRate: '0.8%',
  }),
  pauseFleet: async () => ({
    pausedCampaigns: 2,
    success: true,
  }),
  resumeFleet: async () => ({
    resumedCampaigns: 2,
    success: true,
  }),
  getDotsList: async () => [
    { name: 'Deliverability', email: 'hello@getgatewaysglobal.com', status: 'active', sentToday: 18 },
    { name: 'Outreach_01', email: 'team@getgatewaysglobal.com', status: 'active', sentToday: 15 },
  ],
}

describe('Telegram Bot C2', () => {
  it('verifies sender against authorized admin chat ID', () => {
    assert.equal(verifyTelegramSender('123456789', mockContext.adminChatId), true)
    assert.equal(verifyTelegramSender('999999999', mockContext.adminChatId), false)
    assert.equal(verifyTelegramSender('', mockContext.adminChatId), false)
  })

  it('rejects unauthorized users with access denied message', async () => {
    const response = await handleTelegramCommand('/status', 'unauthorized_user', mockContext)
    assert.match(response, /Access denied/i)
  })

  it('responds to /help with command list', async () => {
    const response = await handleTelegramCommand('/help', '123456789', mockContext)
    assert.match(response, /\/status/i)
    assert.match(response, /\/pause/i)
    assert.match(response, /\/resume/i)
    assert.match(response, /\/dots/i)
  })

  it('responds to /status with fleet progress and metrics', async () => {
    const response = await handleTelegramCommand('/status', '123456789', mockContext)
    assert.match(response, /420 \/ 1000/i)
    assert.match(response, /Active Mailboxes:<\/b> 16/i)
    assert.match(response, /0\.8% bounce rate/i)
  })

  it('responds to /pause by calling pauseFleet and returning confirmation', async () => {
    const response = await handleTelegramCommand('/pause', '123456789', mockContext)
    assert.match(response, /Fleet paused/i)
    assert.match(response, /2 campaigns paused/i)
  })

  it('responds to /resume by calling resumeFleet and returning confirmation', async () => {
    const response = await handleTelegramCommand('/resume', '123456789', mockContext)
    assert.match(response, /Fleet resumed/i)
    assert.match(response, /2 campaigns resumed/i)
  })

  it('responds to /dots with summary of active personas and capacity', async () => {
    const response = await handleTelegramCommand('/dots', '123456789', mockContext)
    assert.match(response, /OpenDots Outreach Fleet/i)
    assert.match(response, /Capacity: <b>40\/day<\/b>/i)
    assert.match(response, /Deliverability/i)
    assert.match(response, /hello@getgatewaysglobal\.com/i)
  })

  it('responds to /fleet as an alias for /dots', async () => {
    const response = await handleTelegramCommand('/fleet', '123456789', mockContext)
    assert.match(response, /OpenDots Outreach Fleet/i)
    assert.match(response, /Capacity:/i)
  })

  it('validates telegram webhook secret header correctly', async () => {
    const { verifyTelegramWebhookSecret } = await import('./telegram-bot')

    // When secret is configured
    assert.equal(verifyTelegramWebhookSecret('my-secret-token', 'my-secret-token'), true)
    assert.equal(verifyTelegramWebhookSecret('wrong-token', 'my-secret-token'), false)
    assert.equal(verifyTelegramWebhookSecret(null, 'my-secret-token'), false)
    assert.equal(verifyTelegramWebhookSecret(undefined, 'my-secret-token'), false)
    assert.equal(verifyTelegramWebhookSecret('', 'my-secret-token'), false)

    // When secret is not configured (optional / dev mode)
    assert.equal(verifyTelegramWebhookSecret(null, ''), true)
    assert.equal(verifyTelegramWebhookSecret(undefined, undefined), true)
  })

  it('formats post-mission deliverability scorecard with metrics and action buttons', async () => {
    const { formatMissionScorecard } = await import('./telegram-bot')

    const scorecard = formatMissionScorecard({
      missionTitle: 'Q4 Fintech Outbound',
      dotName: 'Sarah Jenkins',
      dotEmail: 'sarah@gateways.global',
      targetCount: 100,
      metrics: {
        sent: 100,
        delivered: 98,
        bounced: 2,
        complaints: 0,
        deliverabilityRate: 98.0,
        bounceRate: 2.0,
        complaintRate: 0.0,
        estimatedInboxing: 96,
      },
      espBreakdown: {
        google: 40,
        microsoft: 30,
        yahoo: 20,
        corporate: 10,
      },
      dashboardBaseUrl: 'https://mail.gateways.global',
    })

    assert.match(scorecard.message, /Mission Scorecard: Q4 Fintech Outbound/i)
    assert.match(scorecard.message, /Sarah Jenkins/i)
    assert.match(scorecard.message, /sarah@gateways\.global/i)
    assert.match(scorecard.message, /98 \/ 100/i)
    assert.match(scorecard.message, /Bounce Rate:<\/b> 2%|Bounce Rate:<\/b> 2\.0%/i)
    assert.match(scorecard.message, /Estimated Inboxing:<\/b> 96%/i)
    assert.match(scorecard.message, /Google: 40/i)


    // Verify inline keyboard action buttons
    assert.ok(scorecard.replyMarkup?.inline_keyboard)
    const buttons = scorecard.replyMarkup.inline_keyboard.flat()
    assert.ok(buttons.some((b) => b.text.includes('View Inbound Replies')))
    assert.ok(buttons.some((b) => b.text.includes('Queue Next Mission')))
  })
})


