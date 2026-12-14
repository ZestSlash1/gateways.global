/**
 * Classifies an inbound message in a sending mailbox that came from a lead
 * we emailed:
 *  - auto:        out-of-office / autoresponder (RFC 3834 Auto-Submitted and
 *                 the common vendor headers, or an auto-reply subject)
 *  - unsubscribe: a human asking to stop ("remove me", "unsubscribe", ...)
 *                 -- honoured like a one-click unsubscribe
 *  - human:       anything else, i.e. a real reply worth reading
 */
export type ReplyKind = 'human' | 'auto' | 'unsubscribe'

export interface ReplyInput {
  headers: Record<string, string | undefined>
  subject?: string
  text?: string
}

const AUTO_SUBJECT = /^\s*(automatic reply|auto[- ]?reply|autoreply|out of (the )?office|ooo\b|away from (the )?office|on (annual )?leave|vacation (reply|response)|abwesenheit|r[ée]ponse automatique|respuesta autom[áa]tica)/i

const OPT_OUT = /\b(unsubscribe|remove me|take me off|stop (e-?mailing|sending|contacting|messaging)|don'?t (e-?mail|contact|message) me|do not (e-?mail|contact|message)|no more e-?mails?|opt[- ]?out|not interested,? (please )?(remove|stop))\b/i

/** The part of a reply the sender actually wrote: drops quoted lines and everything after the quote header. */
export function newReplyText(text: string): string {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (const line of lines) {
    if (/^\s*>/.test(line)) continue
    if (/^\s*On .{3,200} wrote:\s*$/i.test(line)) break
    if (/^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}/i.test(line)) break
    if (/^\s*From:\s.+/i.test(line) && out.length > 0) break
    out.push(line)
  }
  return out.join('\n').trim()
}

export function classifyReply(input: ReplyInput): ReplyKind {
  const h = Object.fromEntries(Object.entries(input.headers).map(([k, v]) => [k.toLowerCase(), (v || '').toLowerCase().trim()]))
  const autoSubmitted = h['auto-submitted']
  if (autoSubmitted && autoSubmitted !== 'no') return 'auto'
  if (h['x-autoreply'] || h['x-autorespond'] || h['x-auto-response-suppress']?.includes('all')) return 'auto'
  if (['auto_reply', 'auto-reply', 'autoreply'].includes(h['precedence'] || '')) return 'auto'
  if (AUTO_SUBJECT.test(input.subject || '')) return 'auto'

  const written = newReplyText(input.text || '').slice(0, 600)
  if (OPT_OUT.test(written) || /^\s*(stop|unsubscribe|remove)\s*[.!]?\s*$/i.test(written)) return 'unsubscribe'
  return 'human'
}
