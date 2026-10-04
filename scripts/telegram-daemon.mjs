#!/usr/bin/env node
/**
 * Telegram C2 Long-Polling Daemon
 * Connects directly to Telegram Bot API to process commands when webhooks are not used.
 * Run via: node scripts/telegram-daemon.mjs
 */

import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')

// Simple .env.local loader
const envPath = resolve(rootDir, '.env.local')
if (existsSync(envPath)) {
  const content = readFileSync(envPath, 'utf8')
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim()
      let val = trimmed.slice(eq + 1).trim()
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1)
      if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1)
      if (!process.env[key]) process.env[key] = val
    }
  }
}

const token = process.env.TELEGRAM_BOT_TOKEN
const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID

if (!token || !adminChatId) {
  console.log('[Telegram C2] Notice: TELEGRAM_BOT_TOKEN or TELEGRAM_ADMIN_CHAT_ID is not configured.')
  console.log('[Telegram C2] Add them to .env.local to activate the Telegram bot.')
  process.exit(0)
}

console.log('[Telegram C2] Daemon starting for admin chat ID:', adminChatId)

let offset = 0
let running = true

process.on('SIGINT', () => {
  console.log('\n[Telegram C2] Stopping daemon...')
  running = false
  process.exit(0)
})

process.on('SIGTERM', () => {
  running = false
  process.exit(0)
})

async function poll() {
  while (running) {
    try {
      const url = `https://api.telegram.org/bot${token}/getUpdates?offset=${offset}&timeout=20`
      const res = await fetch(url)
      if (!res.ok) {
        console.warn(`[Telegram C2] Telegram API returned HTTP ${res.status}; waiting 5s...`)
        await new Promise((r) => setTimeout(r, 5000))
        continue
      }

      const data = await res.json()
      if (!data.ok || !Array.isArray(data.result)) {
        await new Promise((r) => setTimeout(r, 2000))
        continue
      }

      for (const update of data.result) {
        offset = Math.max(offset, update.update_id + 1)

        const text = update.message?.text
        const chatId = String(update.message?.chat?.id || '')

        if (!text || !chatId) continue

        if (chatId !== String(adminChatId).trim()) {
          console.log(`[Telegram C2] Rejected message from unauthorized user: ${chatId}`)
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: '⛔ <b>Access denied.</b> You are not authorized to control this fleet.',
              parse_mode: 'HTML',
            }),
          }).catch(() => {})
          continue
        }

        console.log(`[Telegram C2] Received command: "${text}" from admin`)

        // Dynamically invoke Conduit API or local handler
        const conduitUrl = process.env.CONDUIT_INTERNAL_URL || 'http://127.0.0.1:3100'
        let reply = '⚠️ Conduit is not answering.'

        try {
          const webhookRes = await fetch(`${conduitUrl}/api/webhooks/telegram`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(update),
          })
          const webhookData = await webhookRes.json()
          reply = webhookData.text || 'Command processed.'
        } catch (err) {
          reply = `⚠️ Error connecting to Conduit: ${err.message}`
        }

        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: reply,
            parse_mode: 'HTML',
          }),
        }).catch((err) => console.error('[Telegram C2] Send error:', err))
      }
    } catch (err) {
      console.error('[Telegram C2] Polling error:', err.message)
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

poll()
