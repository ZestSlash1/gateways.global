import 'server-only'

import nodemailer, { type Transporter } from 'nodemailer'
import { getSmtpConfig, getSmtpAccounts, isSmtpConfigured } from '@/lib/server/secrets'

export { isSmtpConfigured }

const transporterCache = new Map<string, { transporter: Transporter; from: string }>()

async function getTransporterFor(fromAddress?: string): Promise<{ transporter: Transporter; from: string }> {
  const config = getSmtpConfig()
  const accounts = getSmtpAccounts()

  const normalizedFrom = fromAddress?.toLowerCase().trim()
  const cacheKey = normalizedFrom || config.user

  const cached = transporterCache.get(cacheKey)
  if (cached) return cached

  let user = config.user
  let password = config.password

  if (normalizedFrom) {
    if (accounts[normalizedFrom]) {
      user = normalizedFrom
      password = accounts[normalizedFrom]
    } else {
      // Dynamic fallback: look up mailbox's password from Supabase
      try {
        const { supabase } = await import('@/lib/supabase')
        if (supabase) {
          const { data } = await supabase
            .from('mailboxes')
            .select('smtp_password')
            .eq('email', normalizedFrom)
            .single()
          if (data?.smtp_password) {
            user = normalizedFrom
            password = data.smtp_password
          }
        }
      } catch (err) {
        console.warn(`[mailer] Could not load dynamic credentials for ${normalizedFrom}:`, err)
      }
    }
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user, pass: password },
  })

  const entry = { transporter, from: user }
  transporterCache.set(cacheKey, entry)
  return entry
}

/**
 * Lists sendable mailbox addresses: the default SMTP_USER plus any accounts
 * configured via SMTP_ACCOUNTS.
 */
export function listSendableAccounts(): string[] {
  const config = getSmtpConfig()
  const accounts = getSmtpAccounts()
  return Array.from(new Set([config.user, ...Object.keys(accounts)]))
}

export interface SendMailInput {
  to: string
  subject: string
  html?: string
  text?: string
  headers?: Record<string, string>
  replyTo?: string
  /** Mailbox address to authenticate and send as. Falls back to SMTP_USER when unset or unknown. */
  from?: string
}

export interface SendMailResult {
  messageId: string
  accepted: (string | { address: string })[]
  rejected: (string | { address: string })[]
}

/**
 * Sends a single email directly over SMTP (no n8n hop). Throws if SMTP is
 * not configured or the send fails — callers decide how to record failure.
 */
export async function sendMail(input: SendMailInput): Promise<SendMailResult> {
  const { transporter, from } = await getTransporterFor(input.from)

  const info = await transporter.sendMail({
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text ?? (input.html ? undefined : ''),
    headers: input.headers,
    replyTo: input.replyTo,
  })

  return {
    messageId: info.messageId,
    accepted: info.accepted ?? [],
    rejected: info.rejected ?? [],
  }
}

/**
 * Verifies the SMTP connection/credentials for a given mailbox (or the
 * default one) without sending mail.
 */
export async function verifyMailer(fromAddress?: string): Promise<boolean> {
  const { transporter } = await getTransporterFor(fromAddress)
  return transporter.verify()
}
