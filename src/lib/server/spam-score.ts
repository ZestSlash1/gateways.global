import 'server-only'

import MailComposer from 'nodemailer/lib/mail-composer'
import { renderCampaignEmail } from '@/lib/server/blast-worker'
import { spamVerdict, type SpamSymbol, type SpamScoreResult } from '@/lib/spam-verdict'

/**
 * Pre-send spam scoring with mailcow's rspamd (the same engine family many
 * receivers run). The message is scored as a receiver would see it: arriving
 * from our sending IP, addressed to a Gmail recipient.
 *
 * rspamd's normal worker (port 11333) is only reachable on mailcow's Docker
 * network; its container IP is not pinned by mailcow, so it is configurable.
 */
const rspamdUrl = () => (process.env.RSPAMD_URL?.trim() || 'http://172.22.1.9:11333').replace(/\/$/, '')
const SENDING_IP = process.env.SENDING_IPS?.split(',')[0]?.trim() || '2.28.233.244'
const HELO = process.env.SMTP_HOST?.trim() || 'mx.gateways.global'
const SAMPLE_RECIPIENT = 'someone@gmail.com'

export class SpamCheckUnavailableError extends Error {}

async function compose(input: { from: string; to: string; subject: string; html?: string; text: string; headers?: Record<string, string> }): Promise<Buffer> {
  return new MailComposer({
    ...input,
    date: new Date(),
    messageId: `<${crypto.randomUUID()}@${input.from.split('@')[1]}>`,
  })
    .compile()
    .build()
}

async function rspamdCheck(raw: Buffer, from: string): Promise<{ score: number; symbols: SpamSymbol[] }> {
  let res: Response
  try {
    res = await fetch(`${rspamdUrl()}/checkv2`, {
      method: 'POST',
      body: new Uint8Array(raw),
      headers: { IP: SENDING_IP, Helo: HELO, From: from, Rcpt: SAMPLE_RECIPIENT },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (err) {
    throw new SpamCheckUnavailableError(`rspamd unreachable at ${rspamdUrl()}: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (!res.ok) throw new SpamCheckUnavailableError(`rspamd returned HTTP ${res.status}`)
  const body = (await res.json()) as { score?: number; symbols?: Record<string, { score?: number; description?: string }> }
  if (typeof body.score !== 'number') throw new SpamCheckUnavailableError('rspamd returned no score')
  const symbols = Object.entries(body.symbols || {})
    .map(([name, s]) => ({ name, score: Math.round((s.score || 0) * 100) / 100, description: s.description || '' }))
    .filter((s) => s.score !== 0)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
  return { score: Math.round(body.score * 100) / 100, symbols }
}

/**
 * Scores a campaign's rendered email (spintax, merge fields, unsubscribe
 * headers, tracked links) and, separately, a one-line plain message from the
 * same mailbox. The difference is what the copy itself adds; the baseline is
 * the domain/IP (a young domain scores points no template can remove).
 */
export async function scoreCampaignContent(input: {
  subject: string
  bodyTemplate: string
  fromMailbox: string
  trackOpens?: boolean
  campaignId?: string
}): Promise<SpamScoreResult> {
  const from = input.fromMailbox.toLowerCase().trim()
  const rendered = renderCampaignEmail({
    campaignId: input.campaignId || 'spam-check',
    subject: input.subject,
    bodyTemplate: input.bodyTemplate,
    recipientEmail: SAMPLE_RECIPIENT,
    mergeData: { email: SAMPLE_RECIPIENT, firstName: 'Alex', lastName: 'Morgan', company: 'Acme' },
    sendingMailbox: from,
    trackOpens: input.trackOpens,
  })
  const [campaign, baseline] = await Promise.all([
    compose({ from, to: SAMPLE_RECIPIENT, ...rendered }).then((raw) => rspamdCheck(raw, from)),
    compose({ from, to: SAMPLE_RECIPIENT, subject: 'Quick question', text: 'Hi, are you the right person to talk to about this?' }).then(
      (raw) => rspamdCheck(raw, from)
    ),
  ])
  const baselineNames = new Set(baseline.symbols.map((s) => `${s.name}:${s.score}`))
  return spamVerdict({
    total: campaign.score,
    baseline: baseline.score,
    symbols: campaign.symbols.map((s) => ({ ...s, fromBaseline: baselineNames.has(`${s.name}:${s.score}`) })),
  })
}
