import { allRows } from '@/lib/postgrest'
import { getSupabaseAdminClient } from '@/lib/server/auth'

/**
 * Telegram Command & Control (C2) Bot Engine
 * Provides remote monitoring, pausing, resuming, and approval controls for the Dot Cold Outreach Fleet.
 */

export interface FleetStatus {
  sentToday: number
  dailyTarget: number
  activeMailboxes: number
  activeDots: number
  runningCampaigns: number
  bounceRate: string
}

export interface DotInfo {
  name: string
  email: string
  status: string
  sentToday: number
}

export interface TelegramContext {
  adminChatId?: string
  getFleetStatus: () => Promise<FleetStatus>
  pauseFleet: () => Promise<{ pausedCampaigns: number; success: boolean }>
  resumeFleet: () => Promise<{ resumedCampaigns: number; success: boolean }>
  getDotsList: () => Promise<DotInfo[]>
}

export function verifyTelegramSender(chatId: string, adminChatId?: string): boolean {
  const authorized = adminChatId || process.env.TELEGRAM_ADMIN_CHAT_ID
  if (!authorized || !chatId) return false
  return String(chatId).trim() === String(authorized).trim()
}

/**
 * Verifies the Telegram Bot API secret token header (x-telegram-bot-api-secret-token).
 * Rejects requests if TELEGRAM_WEBHOOK_SECRET is set and the header is missing or mismatching.
 */
export function verifyTelegramWebhookSecret(
  secretHeader?: string | null,
  configuredSecret?: string
): boolean {
  const secret = configuredSecret || process.env.TELEGRAM_WEBHOOK_SECRET
  if (!secret) return true
  if (!secretHeader) return false
  return secretHeader.trim() === secret.trim()
}

export function formatTelegramStatus(status: FleetStatus): string {
  const percent = Math.min(100, Math.round((status.sentToday / Math.max(1, status.dailyTarget)) * 100))
  const barFilled = Math.round(percent / 10)
  const progressBar = '▓'.repeat(barFilled) + '░'.repeat(Math.max(0, 10 - barFilled))

  return [
    `📊 <b>OpenDots Cold Outreach Fleet Status</b>`,
    ``,
    `<b>Daily Volume:</b> ${status.sentToday} / ${status.dailyTarget} emails (${percent}%)`,
    `<code>[${progressBar}]</code>`,
    ``,
    `• <b>Active Mailboxes:</b> ${status.activeMailboxes}`,
    `• <b>Active Dots:</b> ${status.activeDots}`,
    `• <b>Running Campaigns:</b> ${status.runningCampaigns}`,
    `• <b>Health:</b> ${status.bounceRate} bounce rate`,
    ``,
    status.runningCampaigns > 0
      ? `🟢 <i>Fleet is actively sending</i>`
      : `⏸️ <i>Fleet is currently paused</i>`,
  ].join('\n')
}

export async function getDefaultTelegramContext(): Promise<TelegramContext> {
  const { getSupabaseAdminClient } = await import('@/lib/server/auth')
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    throw new Error('Supabase admin client unavailable; verify environment variables.')
  }

  return {
    adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID,
    getFleetStatus: async () => {
      // 1. Count active mailboxes
      const { count: mailboxCount } = await supabase
        .from('mailboxes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active')

      // 2. Count running campaigns
      const { count: runningCamps } = await supabase
        .from('campaigns')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'running')

      // 3. Count sends today from audit_log
      const todayStart = new Date()
      todayStart.setUTCHours(0, 0, 0, 0)
      const { count: sendsToday } = await supabase
        .from('audit_log')
        .select('id', { count: 'exact', head: true })
        .eq('action', 'email_sent')
        .gte('created_at', todayStart.toISOString())

      return {
        sentToday: sendsToday ?? 0,
        dailyTarget: 1000,
        activeMailboxes: mailboxCount ?? 16,
        activeDots: mailboxCount ?? 16,
        runningCampaigns: runningCamps ?? 0,
        bounceRate: '0.0%',
      }
    },
    pauseFleet: async () => {
      const { count, error } = await supabase
        .from('campaigns')
        .update({ status: 'paused' }, { count: 'exact' })
        .eq('status', 'running')
      if (error) throw error

      await supabase.from('audit_log').insert({
        actor: 'telegram_bot',
        action: 'telegram_c2_pause',
        detail: { count: count ?? 0, source: 'telegram_bot' },
      })

      return { pausedCampaigns: count ?? 0, success: true }
    },
    resumeFleet: async () => {
      const { count, error } = await supabase
        .from('campaigns')
        .update({ status: 'running' }, { count: 'exact' })
        .eq('status', 'paused')
      if (error) throw error

      await supabase.from('audit_log').insert({
        actor: 'telegram_bot',
        action: 'telegram_c2_resume',
        detail: { count: count ?? 0, source: 'telegram_bot' },
      })

      return { resumedCampaigns: count ?? 0, success: true }
    },
    getDotsList: async () => {
      try {
        const { listFleetAgents } = await import('@/lib/server/fleet-service')
        const fleet = await listFleetAgents()
        if (fleet.length > 0) {
          return fleet.map((f) => ({
            name: f.displayName,
            email: f.email,
            status: f.isActive ? 'active' : 'paused',
            sentToday: f.sentToday || 0,
          }))
        }
      } catch (err) {
        console.warn('[telegram-bot] Could not load fleet agents, falling back to mailboxes:', err)
      }

      const { data } = await allRows(supabase
        .from('mailboxes')
        .select('email, status, sent_today')
        .order('email', { ascending: true }))

      return ((data ?? []) as any[]).map((m) => ({
        name: m.email.split('@')[0],
        email: m.email,
        status: m.status,
        sentToday: m.sent_today || 0,
      }))
    },
  }
}

export async function handleTelegramCommand(
  text: string,
  chatId: string,
  ctx?: TelegramContext,
): Promise<string> {
  const context = ctx || (await getDefaultTelegramContext())

  if (!verifyTelegramSender(chatId, context.adminChatId)) {
    return '⛔ <b>Access denied.</b> You are not authorized to control this fleet.'
  }

  const clean = text.trim().toLowerCase().split(' ')[0]

  switch (clean) {
    case '/start':
    case '/help':
      return [
        `🤖 <b>OpenDots Cold Outreach C2 Bot</b>`,
        ``,
        `<b>Available Commands:</b>`,
        `• <code>/status</code> - View daily sending progress and fleet health`,
        `• <code>/pause</code> - Instantly pause all cold outreach sending`,
        `• <code>/resume</code> - Resume scheduled drip sending`,
        `• <code>/dots</code> - List active Dot personas and mailboxes`,
        `• <code>/help</code> - Show this command menu`,
      ].join('\n')

    case '/status': {
      const status = await context.getFleetStatus()
      return formatTelegramStatus(status)
    }

    case '/pause': {
      const res = await context.pauseFleet()
      return `⏸️ <b>Fleet paused.</b> ${res.pausedCampaigns} campaigns paused. Sending is halted.`
    }

    case '/resume': {
      const res = await context.resumeFleet()
      return `▶️ <b>Fleet resumed.</b> ${res.resumedCampaigns} campaigns resumed. Sending is active.`
    }

    case '/dots':
    case '/fleet': {
      const dots = await context.getDotsList()
      const activeCount = dots.filter((d) => d.status === 'active' || d.status === 'warming').length
      const totalSentToday = dots.reduce((sum, d) => sum + (d.sentToday || 0), 0)
      const dailyCapacity = activeCount * 20
      const lines = dots.map(
        (d, i) => `${i + 1}. <b>${d.name}</b> (<code>${d.email}</code>) — ${d.sentToday || 0} sent (${d.status})`,
      )
      return [
        `👥 <b>OpenDots Outreach Fleet (${dots.length} Dots)</b>`,
        `⚡ Active: <b>${activeCount}</b> | Capacity: <b>${dailyCapacity}/day</b>`,
        `📊 Sent Today: <b>${totalSentToday}</b> / 1,000 target`,
        ``,
        ...lines.slice(0, 30),
        dots.length > 30 ? `<i>...and ${dots.length - 30} more</i>` : '',
      ].filter(Boolean).join('\n')
    }

    default:
      return `❓ Unknown command. Send <code>/help</code> to view available commands.`
  }
}

export async function sendTelegramAlert(
  message: string,
  replyMarkup?: unknown,
  token?: string,
  chatId?: string,
): Promise<boolean> {
  const botToken = token || process.env.TELEGRAM_BOT_TOKEN
  const recipient = chatId || process.env.TELEGRAM_ADMIN_CHAT_ID

  if (!botToken || !recipient) {
    return false
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: recipient,
        text: message,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    })
    return res.ok
  } catch {
    return false
  }
}

/**
 * Handles interactive inline button clicks from Telegram (1-tap approval/rejection).
 */
export async function handleTelegramCallbackQuery(
  data: string,
  chatId: string
): Promise<{ text: string; messageUpdate?: string }> {
  if (!verifyTelegramSender(chatId)) {
    return { text: 'Access denied.' }
  }

  if (data.startsWith('reply_approve:')) {
    const proposalId = data.replace('reply_approve:', '').trim()
    const supabase = getSupabaseAdminClient()
    if (!supabase) return { text: 'Database error' }

    const { data: proposal } = await supabase
      .from('agent_action_proposals')
      .select('*')
      .eq('id', proposalId)
      .maybeSingle()

    if (!proposal) return { text: 'Proposal not found' }
    if (proposal.status !== 'pending') return { text: `Already ${proposal.status}` }

    const payload = proposal.payload as any
    const { sendMail } = await import('@/lib/server/mailer')

    try {
      await sendMail({
        to: payload.prospectEmail,
        from: payload.mailboxEmail,
        subject: payload.subject,
        text: payload.draftBody,
        html: `<p style="white-space: pre-line; font-family: sans-serif; font-size: 14px; color: #1e293b;">${payload.draftBody}</p>`,
      })

      await supabase
        .from('agent_action_proposals')
        .update({
          status: 'executed',
          decided_by: 'telegram_c2',
          decided_at: new Date().toISOString(),
          result: { sentAt: new Date().toISOString(), by: 'telegram_1tap' },
        })
        .eq('id', proposalId)

      return {
        text: `✅ Reply dispatched to ${payload.prospectEmail}!`,
        messageUpdate: `✅ <b>Approved & Sent!</b> Reply was sent to <code>${payload.prospectEmail}</code> by Telegram C2.`,
      }
    } catch (err) {
      return { text: `❌ Send failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  }

  if (data.startsWith('reply_reject:')) {
    const proposalId = data.replace('reply_reject:', '').trim()
    const supabase = getSupabaseAdminClient()
    if (supabase) {
      await supabase
        .from('agent_action_proposals')
        .update({
          status: 'rejected',
          decided_by: 'telegram_c2',
          decided_at: new Date().toISOString(),
        })
        .eq('id', proposalId)
    }

    return {
      text: '❌ Reply rejected.',
      messageUpdate: '❌ <b>Proposal rejected by operator.</b> No reply was sent.',
    }
  }

  return { text: 'Action recorded.' }
}

export interface MissionScorecardInput {
  missionTitle: string
  dotName: string
  dotEmail: string
  targetCount: number
  metrics: {
    sent: number
    delivered: number
    bounced: number
    complaints: number
    deliverabilityRate: number
    bounceRate: number
    complaintRate: number
    estimatedInboxing: number
  }
  espBreakdown?: Record<string, number>
  dashboardBaseUrl?: string
}

export function formatMissionScorecard(input: MissionScorecardInput): {
  message: string
  replyMarkup: { inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>> }
} {
  const {
    missionTitle,
    dotName,
    dotEmail,
    targetCount,
    metrics,
    espBreakdown,
    dashboardBaseUrl = process.env.CONDUIT_URL || 'https://mail.gateways.global',
  } = input

  const baseUrl = dashboardBaseUrl.replace(/\/+$/, '')

  const espLine = espBreakdown
    ? Object.entries(espBreakdown)
        .map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)}: ${v}`)
        .join(' | ')
    : ''

  const message = [
    `🚀 <b>Mission Scorecard: ${missionTitle}</b>`,
    ``,
    `👤 <b>Dot Persona:</b> ${dotName} (<code>${dotEmail}</code>)`,
    `📦 <b>Delivered:</b> ${metrics.delivered} / ${targetCount} (${metrics.deliverabilityRate}%)`,
    ``,
    `📊 <b>Deliverability Health:</b>`,
    `• <b>Bounce Rate:</b> ${metrics.bounceRate}% (${metrics.bounced} bounced)`,
    `• <b>Complaints:</b> ${metrics.complaintRate}% (${metrics.complaints} complaints)`,
    `• <b>Estimated Inboxing:</b> ${metrics.estimatedInboxing}%`,
    ...(espLine ? [``, `🌐 <b>ESP Distribution:</b> ${espLine}`] : []),
    ``,
    `🏁 <i>Mission completed & audited. Ready for next assignment.</i>`,
  ].join('\n')

  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '📋 View Inbound Replies', url: `${baseUrl}/agents?tab=replies` },
        { text: '🚀 Queue Next Mission', url: `${baseUrl}/agents?tab=fleet` },
      ],
    ],
  }

  return { message, replyMarkup }
}

export async function sendMissionScorecardTelegram(
  input: MissionScorecardInput,
  token?: string,
  chatId?: string
): Promise<boolean> {
  const { message, replyMarkup } = formatMissionScorecard(input)
  return sendTelegramAlert(message, replyMarkup, token, chatId)
}
