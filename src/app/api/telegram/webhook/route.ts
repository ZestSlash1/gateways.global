import { NextRequest, NextResponse } from 'next/server'
import { handleTelegramCommand, verifyTelegramSender } from '@/lib/server/telegram-bot'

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

    try {
      const replyText = await handleTelegramCommand(text, chatId)
      return NextResponse.json({
        method: 'sendMessage',
        chat_id: chatId,
        text: replyText,
        parse_mode: 'HTML',
      })
    } catch (err) {
      return NextResponse.json({
        method: 'sendMessage',
        chat_id: chatId,
        text: `⚠️ Error executing command: ${err instanceof Error ? err.message : String(err)}`,
        parse_mode: 'HTML',
      })
    }
  }

  return NextResponse.json({ ok: true })
}

export async function GET() {
  const configured = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_ADMIN_CHAT_ID)
  return NextResponse.json({
    status: 'online',
    service: 'telegram-c2-webhook',
    configured,
  })
}
