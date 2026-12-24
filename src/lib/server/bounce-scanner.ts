import { allRows } from '@/lib/postgrest'
import 'server-only'

import { scannerTls } from './imap-tls'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { getSmtpConfig, getSmtpAccounts } from './secrets'
import { blocklistSubscriber } from '@/lib/listmonk'
import { insertSuppressionItem, supabase } from '@/lib/supabase'
import { recordBounceOrComplaint } from '@/lib/warmup-guard'
import { extractReportXml, storeDmarcReportXml } from './dmarc-reports'

export interface BounceHit {
  mailbox: string
  recipient: string
  /**
   * hard:  the address itself is bad (5.1.x unknown user, 5.2.1 disabled,
   *        5.5.0 mailbox unavailable) -- suppress the recipient.
   * block: rejected for policy/reputation (5.7.x, e.g. Gmail's "very low
   *        reputation of the sending domain") -- a sender problem, not a bad
   *        address. Counts against the campaign and mailbox, but the
   *        recipient is not suppressed.
   * soft:  temporary (4.x.x / delayed).
   */
  type: 'hard' | 'block' | 'soft'
  statusCode?: string
  subject?: string
}

export interface BounceScanResult {
  mailboxesScanned: string[]
  messagesSeen: number
  hardBounces: BounceHit[]
  blockBounces: BounceHit[]
  softBounces: BounceHit[]
  /** DMARC aggregate reports (rua mail to postmaster@) stored this run. */
  dmarcReportsStored: number
  errors: Array<{ mailbox: string; message: string }>
}

/**
 * Every mailbox this app can send from - the same credentials used for
 * SMTP submission double as the IMAP login for mailcow, so no separate
 * bounce-catching mailbox is needed. Sends always use the sending
 * mailbox's own address as the envelope sender (mailcow rejects a
 * mismatched envelope-from as spoofing - reject_sender_login_mismatch),
 * so bounces naturally land back in the mailbox that sent the original
 * message, not a centralized inbox.
 */
export async function listMailboxCredentials(): Promise<Array<{ email: string; password: string }>> {
  const config = getSmtpConfig()
  const accounts = getSmtpAccounts()
  const seen = new Set<string>([config.user])
  const creds = [{ email: config.user, password: config.password }]
  const add = (email: string, password: string) => {
    const key = email.toLowerCase().trim()
    if (!password || seen.has(key)) return
    seen.add(key)
    creds.push({ email: key, password })
  }
  for (const [email, password] of Object.entries(accounts)) add(email, password)

  // Mailboxes created from the dashboard live only in the mailboxes table
  // (the mailer already sends from them via the same lookup); without this
  // their bounces were never read.
  if (supabase) {
    const { data, error } = await allRows(supabase.from('mailboxes').select('email, smtp_password'))
    if (error) throw new Error('Could not load dashboard mailboxes')
    for (const row of data || []) add(row.email, row.smtp_password)
  }
  return creds
}

/** See BounceHit.type. */
export function classifyDsn(action: string | undefined, status: string | undefined): BounceHit['type'] | null {
  if (!status) return action === 'failed' ? 'hard' : action === 'delayed' ? 'soft' : null
  const [major, subject, detail] = status.split('.').map(Number)
  if (major === 4 || action === 'delayed') return 'soft'
  if (action !== 'failed' && major !== 5) return null
  if (subject === 1) return 'hard'
  if (subject === 2 && detail === 1) return 'hard'
  if (subject === 5 && detail === 0) return 'hard'
  return 'block'
}

const DSN_CONTENT_TYPES = new Set(['message/delivery-status', 'text/rfc822-headers'])

function extractDsnFields(text: string): { recipient?: string; status?: string; action?: string } {
  const recipientMatch = text.match(/Final-Recipient:\s*rfc822;\s*<?([^\s>]+)>?/i)
  const originalRecipientMatch = text.match(/Original-Recipient:\s*rfc822;\s*<?([^\s>]+)>?/i)
  const statusMatch = text.match(/Status:\s*(\d\.\d+\.\d+)/i)
  const actionMatch = text.match(/Action:\s*(\w+)/i)

  return {
    recipient: (recipientMatch?.[1] || originalRecipientMatch?.[1])?.toLowerCase(),
    status: statusMatch?.[1],
    action: actionMatch?.[1]?.toLowerCase(),
  }
}

/**
 * IMAP keyword on DMARC reports already stored. Reports are tracked by this
 * rather than \Seen, so one gets stored exactly once even if someone (or an
 * older build of this scanner) read it first.
 */
const DMARC_DONE_KEYWORD = '$ConduitDmarc'

/**
 * Hands every not-yet-stored DMARC aggregate report in the open mailbox to
 * onDmarcReport, read or not. RFC 7489 reports carry a "Report Domain: ...
 * Submitter: ... Report-ID: ..." subject. A report that fails to store stays
 * untagged and is retried on the next run.
 */
async function ingestDmarcReports(
  client: ImapFlow,
  email: string,
  onDmarcReport: (xml: string) => Promise<void>
): Promise<void> {
  const uids = ((await client.search({ subject: 'Report Domain', unKeyword: DMARC_DONE_KEYWORD }, { uid: true })) || []) as number[]
  const done: number[] = []
  for (const uid of uids) {
    const message = await client.fetchOne(uid, { source: true }, { uid: true })
    if (!message || !message.source) continue
    const parsed = await simpleParser(message.source)
    try {
      for (const xml of extractReportXml(parsed.attachments || [])) await onDmarcReport(xml)
      done.push(uid)
    } catch (err) {
      console.error(`[bounce-scanner] DMARC report in ${email} not stored, will retry:`, err)
    }
  }
  if (done.length > 0) {
    await client.messageFlagsAdd({ uid: done.join(',') }, [DMARC_DONE_KEYWORD, '\\Seen'], { uid: true })
  }
}

/**
 * Scans one mailbox's INBOX for unread bounce (DSN/NDR) messages, parses
 * each per RFC 3464, and returns what it found without taking any action
 * (the caller decides what to do with hard vs soft bounces). DMARC aggregate
 * reports go to onDmarcReport (see ingestDmarcReports). Bounces are marked
 * \Seen so they aren't reprocessed on the next run. Anything else (a lead's
 * reply) is left unread for whoever reads the mailbox; the reply scanner
 * tracks those by Message-ID instead.
 */
async function scanMailbox(
  host: string,
  port: number,
  email: string,
  password: string,
  onDmarcReport: (xml: string) => Promise<void>
): Promise<{ messagesSeen: number; hits: BounceHit[] }> {
  const client = new ImapFlow({
    host,
    port,
    secure: true,
    ...scannerTls(),
    auth: { user: email, pass: password },
    logger: false,
  })

  const hits: BounceHit[] = []
  let messagesSeen = 0

  await client.connect()
  try {
    const lock = await client.getMailboxLock('INBOX')
    try {
      await ingestDmarcReports(client, email, onDmarcReport)

      const uids = await client.search({ seen: false }, { uid: true })
      const handledUids: number[] = []
      const reportUids: number[] = []
      for (const uid of uids || []) {
        messagesSeen += 1
        const message = await client.fetchOne(uid, { source: true }, { uid: true })
        if (!message || !message.source) continue

        const parsed = await simpleParser(message.source)

        // A report under a non-standard subject, which ingestDmarcReports' search misses.
        const reports = extractReportXml(parsed.attachments || [])
        if (reports.length > 0) {
          try {
            for (const xml of reports) await onDmarcReport(xml)
            reportUids.push(uid)
          } catch (err) {
            console.error(`[bounce-scanner] DMARC report in ${email} not stored, will retry:`, err)
          }
          continue
        }

        const fromAddress = parsed.from?.value?.[0]?.address?.toLowerCase() || ''
        const subjectLower = (parsed.subject || '').toLowerCase()

        const looksLikeBounce =
          fromAddress.includes('mailer-daemon') ||
          fromAddress.includes('postmaster') ||
          subjectLower.includes('undeliver') ||
          subjectLower.includes('delivery status notification') ||
          subjectLower.includes('returned mail') ||
          subjectLower.includes('failure notice')

        if (!looksLikeBounce) continue
        handledUids.push(uid)

        // Prefer the structured DSN part (RFC 3464); fall back to scanning
        // the whole message body if the bounce isn't a proper multipart/report.
        const dsnAttachment = parsed.attachments?.find((a) =>
          DSN_CONTENT_TYPES.has((a.contentType || '').toLowerCase())
        )
        const dsnText = dsnAttachment
          ? dsnAttachment.content.toString('utf-8')
          : parsed.text || ''

        const { recipient, status, action } = extractDsnFields(dsnText)
        if (!recipient) continue

        const type = classifyDsn(action, status)
        if (type) hits.push({ mailbox: email, recipient, type, statusCode: status, subject: parsed.subject })
      }

      if (handledUids.length > 0) {
        await client.messageFlagsAdd({ uid: handledUids.join(',') }, ['\\Seen'], { uid: true })
      }
      if (reportUids.length > 0) {
        await client.messageFlagsAdd({ uid: reportUids.join(',') }, [DMARC_DONE_KEYWORD, '\\Seen'], { uid: true })
      }
    } finally {
      lock.release()
    }
  } finally {
    await client.logout().catch(() => client.close())
  }

  return { messagesSeen, hits }
}

/**
 * Finds the most recent 'sent' blast_queue row for this recipient and
 * flips it to 'bounced', bumping the owning campaign's bounced_count so
 * /api/cron/bounce-guard's circuit breaker sees real data. Best-effort:
 * a recipient that isn't found in blast_queue (e.g. a manual test send)
 * is not an error, just nothing to correlate.
 */
async function recordCampaignBounce(recipient: string): Promise<void> {
  if (!supabase) return

  const { data: queueRow, error: queueError } = await supabase
    .from('blast_queue')
    .select('id, campaign_id')
    .eq('recipient_email', recipient)
    .eq('status', 'sent')
    .order('sent_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (queueError || !queueRow) return

  await supabase.from('blast_queue').update({ status: 'bounced' }).eq('id', queueRow.id)

  const { data: campaign } = await supabase
    .from('campaigns')
    .select('bounced_count')
    .eq('id', queueRow.campaign_id)
    .maybeSingle()

  if (campaign) {
    await supabase
      .from('campaigns')
      .update({ bounced_count: (campaign.bounced_count || 0) + 1 })
      .eq('id', queueRow.campaign_id)
  }
}

/**
 * Scans every configured sending mailbox for new bounce notifications,
 * blocklists hard-bounced addresses (Listmonk + a durable Supabase audit
 * row, same mechanism as /api/unsubscribe), and updates the originating
 * campaign's bounce count for the bounce-guard circuit breaker. Soft
 * bounces are reported but not suppressed.
 */
export async function scanForBounces(domain: string): Promise<BounceScanResult> {
  const config = getSmtpConfig()
  const imapPort = Number(process.env.BOUNCE_IMAP_PORT?.trim() || '993')
  const credentials = await listMailboxCredentials()

  const result: BounceScanResult = {
    mailboxesScanned: [],
    messagesSeen: 0,
    hardBounces: [],
    blockBounces: [],
    softBounces: [],
    dmarcReportsStored: 0,
    errors: [],
  }

  const onDmarcReport = async (xml: string) => {
    if (await storeDmarcReportXml(xml)) result.dmarcReportsStored += 1
  }

  for (const { email, password } of credentials) {
    try {
      const { messagesSeen, hits } = await scanMailbox(config.host, imapPort, email, password, onDmarcReport)
      result.mailboxesScanned.push(email)
      result.messagesSeen += messagesSeen
      for (const hit of hits) {
        if (hit.type === 'hard') result.hardBounces.push(hit)
        else if (hit.type === 'block') result.blockBounces.push(hit)
        else result.softBounces.push(hit)
      }
    } catch (err) {
      result.errors.push({
        mailbox: email,
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // De-duplicate hard bounces (the same address can bounce for more than
  // one send in a scan window) before suppressing/correlating.
  const uniqueHardRecipients = Array.from(new Set(result.hardBounces.map((h) => h.recipient)))

  for (const recipient of uniqueHardRecipients) {
    try {
      await blocklistSubscriber(recipient)
    } catch (err) {
      result.errors.push({
        mailbox: recipient,
        message: `Failed to blocklist in Listmonk: ${err instanceof Error ? err.message : String(err)}`,
      })
    }

    try {
      await insertSuppressionItem({ domain, email: recipient, reason: 'hard_bounce' })
    } catch (err) {
      console.error('[bounce-scanner] Failed to record suppression audit entry:', err)
    }

    try {
      await recordCampaignBounce(recipient)
    } catch (err) {
      console.error('[bounce-scanner] Failed to correlate bounce to a campaign:', err)
    }
  }

  // Policy/reputation blocks: the message didn't land, so the campaign and
  // the sending mailbox's warmup both see it -- but the address is fine.
  for (const recipient of Array.from(new Set(result.blockBounces.map((h) => h.recipient)))) {
    try {
      await recordCampaignBounce(recipient)
    } catch (err) {
      console.error('[bounce-scanner] Failed to correlate block to a campaign:', err)
    }
  }

  for (const hit of [...result.hardBounces, ...result.blockBounces]) {
    try {
      await recordBounceOrComplaint(hit.mailbox, 'bounce')
    } catch (err) {
      console.error('[bounce-scanner] Failed to record bounce in warmup counter:', err)
    }
  }

  return result
}
