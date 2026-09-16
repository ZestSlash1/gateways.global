import 'server-only'

import nodemailer, { type Transporter } from 'nodemailer'
import { getSmtpConfig, isSmtpConfigured } from '@/lib/server/secrets'

export { isSmtpConfigured }

let cachedTransporter: Transporter | null = null
let cachedFrom = ''

function getTransporter(): { transporter: Transporter; from: string } {
  const config = getSmtpConfig()

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.password },
    })
    cachedFrom = config.from
  }

  return { transporter: cachedTransporter, from: cachedFrom }
}

export interface SendMailInput {
  to: string
  subject: string
  html?: string
  text?: string
  headers?: Record<string, string>
  replyTo?: string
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
  const { transporter, from } = getTransporter()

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
 * Verifies the SMTP connection/credentials without sending mail.
 */
export async function verifyMailer(): Promise<boolean> {
  const { transporter } = getTransporter()
  return transporter.verify()
}
