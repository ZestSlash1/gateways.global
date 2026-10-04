import { NextRequest, NextResponse } from 'next/server'
import {
  handleTelegramCommand,
  handleTelegramCallbackQuery,
  verifyTelegramSender,
} from '@/lib/server/telegram-bot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    chat: {
      id: number | string
      type: string
    }
    text?: string
  }
  callback_query?: {
    id: string
    from: {
      id: number | string
    }
    message?: {
      chat: {
        id: number | string
      }
    }
    data?: string
  }
}

/**
 * Telegram Webhook Endpoint
 * Path: /api/webhooks/telegram (allowlisted by middleware)
 * Receives incoming updates from Telegram Bot API and processes C2 commands.
 */
export async function POST(req: NextRequest) {
  // 1. Verify webhook secret header if configured
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (webhookSecret) {
    const tokenHeader = req.headers.get('x-telegram-bot-api-secret-token')
    if (tokenHeader !== webhookSecret) {
      return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 })
    }
  }

  let body: TelegramUpdate
  try {
    body = (await req.json()) as TelegramUpdate
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  // Handle standard text messages
  if (body.message?.text) {
    const chatId = String(body.message.chat.id)
    const text = body.message.text.trim()

    if (!verifyTelegramSender(chatId)) {
      return NextResponse.json({
        method: 'sendMessage',
        chat_id: chatId,
        text: '⛔ <b>Access denied.</b> You are not authorized to control this fleet.',
        parse_mode: 'HTML',
      })
    }

    const reply = await handleTelegramCommand(text, chatId)

    return NextResponse.json({
      method: 'sendMessage',
      chat_id: chatId,
      text: reply,
      parse_mode: 'HTML',
    })
  }

  // Handle callback queries (inline buttons for 1-tap approvals)
  if (body.callback_query?.data) {
    const chatId = String(body.callback_query.message?.chat.id || body.callback_query.from.id)
    if (!verifyTelegramSender(chatId)) {
      return NextResponse.json({
        method: 'answerCallbackQuery',
        callback_query_id: body.callback_query.id,
        text: 'Access denied.',
        show_alert: true,
      })
    }

    const outcome = await handleTelegramCallbackQuery(body.callback_query.data, chatId)

    return NextResponse.json({
      method: 'answerCallbackQuery',
      callback_query_id: body.callback_query.id,
      text: outcome.text,
      show_alert: true,
    })
  }

  return NextResponse.json({ ok: true })
}
