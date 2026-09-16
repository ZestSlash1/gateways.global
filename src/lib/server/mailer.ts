import 'server-only'

import nodemailer, { type Transporter } from 'nodemailer'
import { getSmtpConfig, getSmtpAccounts, isSmtpConfigured } from '@/lib/server/secrets'

export { isSmtpConfigured }

const transporterCache = new Map<string, { transporter: Transporter; from: string }>()

function getTransporterFor(fromAddress?: string): { transporter: Transporter; from: string } {
  const config = getSmtpConfig()
  const accounts = getSmtpAccounts()

  // Resolve which mailbox to authenticate and send as: an explicit override
  // (if it's a known account) beats the default SMTP_USER identity.
  const account =
    fromAddress && accounts[fromAddress]
      ? { user: fromAddress, password: accounts[fromAddress] }
      : { user: config.user, password: config.password }

  const cacheKey = account.user
  const cached = transporterCache.get(cacheKey)
  if (cached) return cached

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: account.user, pass: account.password },
  })

  const entry = { transporter, from: account.user }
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
  const { transporter, from } = getTransporterFor(input.from)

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
  const { transporter } = getTransporterFor(fromAddress)
  return transporter.verify()
}
