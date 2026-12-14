import { getSupabaseAdminClient } from '@/lib/server/auth'
import { getPersonaForMailbox } from './fleet-service'
import { sendTelegramAlert } from './telegram-bot'

export interface InboundReplyNotificationInput {
  mailbox: string
  from: string
  subject: string
  snippet: string
  campaignId?: string
}

/**
 * Formats a quick AI draft response based on the Dot persona.
 */
export function generatePersonaDraftReply(
  persona: Record<string, string>,
  prospectEmail: string,
  snippet: string
): string {
  const senderName = persona.sender_name || 'Outreach Team'
  const prospectName = prospectEmail.split('@')[0].replace(/[._-]/g, ' ')
  const capitalizedProspect = prospectName.replace(/\b\w/g, (c) => c.toUpperCase())

  return `Hi ${capitalizedProspect},

Thanks for getting back to me! I would be delighted to share more details with you.

Are you open to a brief 10-minute chat this Thursday or Friday to walk through how we can help?

Best regards,
${senderName}
${persona.sender_title || ''}`
}

/**
 * Creates an agent proposal in Supabase and sends an interactive Telegram
 * alert with 1-tap approval buttons [Approve & Send] / [Reject].
 */
export async function notifyTelegramLeadReply(
  input: InboundReplyNotificationInput
): Promise<{ proposalId?: string; alerted: boolean }> {
  const { mailbox, from, subject, snippet, campaignId } = input
  const persona = await getPersonaForMailbox(mailbox)
  const draft = generatePersonaDraftReply(persona, from, snippet)

  const supabase = getSupabaseAdminClient()
  let proposalId = 'none'

  if (supabase) {
    try {
      const { data: proposal } = await supabase
        .from('agent_action_proposals')
        .insert({
          dot_id: `dot-${mailbox.split('@')[0]}`,
          dot_name: persona.sender_name || mailbox,
          action_type: 'recommendation',
          payload: {
            type: 'reply_dispatch',
            prospectEmail: from,
            mailboxEmail: mailbox,
            subject: subject.startsWith('Re:') ? subject : `Re: ${subject}`,
            draftBody: draft,
            incomingMessage: snippet.slice(0, 500),
            campaignId: campaignId || null,
          },
          rationale: `Positive interest detected from ${from}`,
          status: 'pending',
        })
        .select('id')
        .single()

      if (proposal?.id) {
        proposalId = proposal.id
      }
    } catch (err) {
      console.warn('[fleet-reply-alerts] Could not persist proposal:', err)
    }
  }

  // Format rich Telegram message
  const alertText = [
    `🔥 <b>Positive Lead Reply Received!</b>`,
    `👤 <b>From:</b> <code>${from}</code>`,
    `🤖 <b>Dot Persona:</b> ${persona.sender_name} (<code>${mailbox}</code>)`,
    `📝 <b>Prospect Message:</b>`,
    `<i>"${snippet.trim().slice(0, 300)}"</i>`,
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

  const alerted = await sendTelegramAlert(alertText, keyboard)
  return { proposalId, alerted }
}
