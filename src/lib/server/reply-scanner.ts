import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { getSmtpConfig, getSmtpAccounts } from './secrets'
import { insertSuppressionItem } from '@/lib/supabase'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import { getPersonaForMailbox } from './fleet-service'
import { sendTelegramAlert } from './telegram-bot'

export type ReplyIntent = 'auto_responder' | 'unsubscribe' | 'positive_lead' | 'neutral_query'

export interface InboundEmailMessage {
  from: string
  to: string
  subject: string
  text: string
  html?: string
  messageId?: string
  date?: Date
  headers: Record<string, string>
}

export interface ReplyScanResult {
  mailboxesScanned: number
  unsubscribesHandled: number
  positiveLeadsAlerted: number
  errors: string[]
}

/**
 * Checks if the inbound email is an automated out-of-office or delivery notice.
 */
export function isAutoResponder(msg: Pick<InboundEmailMessage, 'subject' | 'headers' | 'text'>): boolean {
  const autoSubmitted = (msg.headers['auto-submitted'] || '').toLowerCase()
  if (autoSubmitted && autoSubmitted !== 'no') return true

  if (msg.headers['x-autoreply'] || msg.headers['x-autorespond']) return true

  const sub = msg.subject.toLowerCase()
  if (
    sub.includes('out of office') ||
    sub.includes('automatic reply') ||
    sub.includes('auto-reply') ||
    sub.includes('autoreply') ||
    sub.includes('away from office') ||
    sub.includes('on vacation')
  ) {
    return true
  }

  const bodySnippet = (msg.text || '').slice(0, 300).toLowerCase()
  if (
    bodySnippet.includes('i am currently out of the office') ||
    bodySnippet.includes('i am away from my desk') ||
    bodySnippet.includes('this is an automated response')
  ) {
    return true
  }

  return false
}

/**
 * Classifies prospect intent based on message content and headers.
 */
export function classifyReplyIntent(msg: InboundEmailMessage): ReplyIntent {
  if (isAutoResponder(msg)) {
    return 'auto_responder'
  }

  const text = `${msg.subject} ${msg.text}`.toLowerCase()

  // Unsubscribe indicators
  const unsubKeywords = [
    'unsubscribe',
    'remove me',
    'take me off',
    'opt out',
    'opt-out',
    'stop emailing',
    'not interested',
    'never email me',
    'wrong person',
    'leave me alone',
  ]
  if (unsubKeywords.some((kw) => text.includes(kw))) {
    return 'unsubscribe'
  }

  // Positive lead indicators
  const positiveKeywords = [
    'interested',
    'tell me more',
    'pricing',
    'cost',
    'demo',
    'schedule',
    'call',
    'available',
    'sounds good',
    'send info',
    'send over',
    'presentation',
    'more details',
    'let\'s chat',
    'lets chat',
    'calendar',
    'zoom',
    'meet',
  ]
  if (positiveKeywords.some((kw) => text.includes(kw))) {
    return 'positive_lead'
  }

  return 'neutral_query'
}

/**
 * Generates an initial AI draft reply matching the Dot persona.
 */
export function generateDraftReply(persona: Record<string, string>, msg: InboundEmailMessage): string {
  const senderName = persona.sender_name || 'Our Team'
  const prospectName = msg.from.split('<')[0].replace(/"/g, '').trim() || 'there'

  return `Hi ${prospectName},

Thanks for getting back to me! I would be delighted to share more details with you.

Are you open to a brief 10-minute chat this Thursday or Friday to walk through how we can help? 

Best regards,
${senderName}
${persona.sender_title || ''}`
}

/**
 * Scans all active fleet mailboxes via IMAP for incoming prospect replies.
 */
export async function scanAllFleetReplies(): Promise<ReplyScanResult> {
  const result: ReplyScanResult = {
    mailboxesScanned: 0,
    unsubscribesHandled: 0,
    positiveLeadsAlerted: 0,
    errors: [],
  }

  const supabase = getSupabaseAdminClient()
  if (!supabase) return result

  // Fetch mailboxes with credentials
  const { data: mailboxes } = await supabase
    .from('mailboxes')
    .select('email, smtp_password')
    .not('smtp_password', 'is', null)

  const config = getSmtpConfig()
  const accounts = getSmtpAccounts()

  const allCreds = new Map<string, string>()
  if (config.password) allCreds.set(config.user.toLowerCase(), config.password)
  for (const [e, p] of Object.entries(accounts)) allCreds.set(e.toLowerCase(), p)
  for (const mb of mailboxes || []) {
    if (mb.smtp_password) allCreds.set(mb.email.toLowerCase(), mb.smtp_password)
  }

  const host = config.host
  const imapPort = Number(process.env.REPLY_IMAP_PORT || '993')

  for (const [email, password] of allCreds.entries()) {
    result.mailboxesScanned++
    const client = new ImapFlow({
      host,
      port: imapPort,
      secure: imapPort !== 143,
      auth: { user: email, pass: password },
      logger: false,
    })

    try {
      await client.connect()
      const lock = await client.getMailboxLock('INBOX')

      try {
        // Fetch unseen messages from the last 2 days
        const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
        const messages = client.fetch({ since, seen: false }, { source: true, uid: true })

        for await (const msg of messages) {
          if (!msg.source) continue
          const parsed = await simpleParser(msg.source)

          const fromAddress = parsed.from?.value[0]?.address || ''
          if (!fromAddress || fromAddress.toLowerCase() === email) continue

          const inbound: InboundEmailMessage = {
            from: fromAddress,
            to: email,
            subject: parsed.subject || '(no subject)',
            text: parsed.text || '',
            html: parsed.html || undefined,
            messageId: parsed.messageId,
            date: parsed.date,
            headers: Object.fromEntries(
              Array.from(parsed.headers.entries()).map(([k, v]) => [k.toLowerCase(), String(v)])
            ),
          }

          const intent = classifyReplyIntent(inbound)

          if (intent === 'unsubscribe') {
            await insertSuppressionItem({
              email: fromAddress.toLowerCase(),
              domain: fromAddress.split('@')[1] || 'global',
              reason: 'unsubscribe',
            })
            result.unsubscribesHandled++
            console.log(`[reply-scanner] Auto-suppressed unsubscribe from ${fromAddress}`)
          } else if (intent === 'positive_lead') {
            // Generate draft and alert Telegram
            const persona = await getPersonaForMailbox(email)
            const draft = generateDraftReply(persona, inbound)

            // Save to agent_action_proposals
            const { data: proposal } = await supabase
              .from('agent_action_proposals')
              .insert({
                dot_id: `dot-${email.split('@')[0]}`,
                dot_name: persona.sender_name || email,
                action_type: 'recommendation',
                payload: {
                  type: 'reply_dispatch',
                  prospectEmail: fromAddress,
                  mailboxEmail: email,
                  subject: `Re: ${inbound.subject.replace(/^re:\s*/i, '')}`,
                  draftBody: draft,
                  incomingMessage: inbound.text.slice(0, 500),
                },
                rationale: `Positive interest detected from ${fromAddress}`,
                status: 'pending',
              })
              .select('id')
              .single()

            const proposalId = proposal?.id || 'none'

            // Send Telegram interactive alert
            const alertText = [
              `🔥 <b>Positive Lead Reply Received!</b>`,
              `👤 <b>From:</b> <code>${fromAddress}</code>`,
              `🤖 <b>Dot Persona:</b> ${persona.sender_name} (<code>${email}</code>)`,
              `📝 <b>Prospect Message:</b>`,
              `<i>"${inbound.text.trim().slice(0, 300)}"</i>`,
              ``,
              `💡 <b>AI Suggested Reply:</b>`,
              `<i>"${draft.trim().slice(0, 300)}"</i>`,
            ].join('\n')

            const keyboard = {
              inline_keyboard: [
                [
                  { text: '✅ Approve & Send', callback_data: `reply_approve:${proposalId}` },
                  { text: '❌ Reject', callback_data: `reply_reject:${proposalId}` },
                ],
              ],
            }

            await sendTelegramAlert(alertText, keyboard)
            result.positiveLeadsAlerted++
          }

          // Mark message as seen so it's not processed again
          await client.messageFlagsAdd({ uid: msg.uid }, ['\\Seen'])
        }
      } finally {
        lock.release()
      }

      await client.logout()
    } catch (err) {
      result.errors.push(`${email}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return result
}
