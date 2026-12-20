import { rowsIn } from '@/lib/postgrest'
import 'server-only'

import { scannerTls } from './imap-tls'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { getSmtpConfig } from './secrets'
import { listMailboxCredentials } from './bounce-scanner'
import { insertSuppressionItem, supabase } from '@/lib/supabase'
import { classifyReply, newReplyText, type ReplyKind } from '@/lib/reply-classifier'

export interface ReplyHit {
  mailbox: string
  from: string
  campaignId: string
  kind: ReplyKind
}

export interface ReplyScanResult {
  mailboxesScanned: number
  since: string
  replies: ReplyHit[]
  errors: Array<{ mailbox: string; message: string }>
}

/** Normal runs re-read this much history; replies are deduplicated by Message-ID. */
const LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000

const AUTO_HEADERS = ['auto-submitted', 'x-autoreply', 'x-autorespond', 'x-auto-response-suppress', 'precedence']

/**
 * The first run (empty email_replies) looks back to the first campaign send,
 * so replies that arrived before this existed -- and that the bounce scanner
 * used to mark read -- are picked up once.
 */
async function scanSince(now: Date): Promise<Date> {
  const fallback = new Date(now.getTime() - LOOKBACK_MS)
  if (!supabase) return fallback
  const { count, error } = await supabase.from('email_replies').select('id', { count: 'exact', head: true })
  if (error) throw error
  if ((count ?? 0) > 0) return fallback
  const { data } = await supabase
    .from('blast_queue')
    .select('sent_at')
    .not('sent_at', 'is', null)
    .order('sent_at', { ascending: true })
    .limit(1)
  return data?.[0]?.sent_at ? new Date(data[0].sent_at) : fallback
}

/** The campaign that emailed this address from this mailbox (most recent send). */
async function findCampaignSend(mailbox: string, from: string): Promise<{ id: string; campaign_id: string } | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('blast_queue')
    .select('id, campaign_id')
    .eq('recipient_email', from)
    .eq('assigned_mailbox', mailbox)
    .not('sent_at', 'is', null)
    .order('sent_at', { ascending: false })
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

async function recountCampaignReplies(campaignId: string): Promise<void> {
  if (!supabase) return
  const { count, error } = await supabase
    .from('blast_queue')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)
    .not('replied_at', 'is', null)
  if (error) throw error
  const { error: updateError } = await supabase.from('campaigns').update({ replied_count: count ?? 0 }).eq('id', campaignId)
  if (updateError) throw updateError
}

async function scanMailbox(
  client: ImapFlow,
  mailbox: string,
  since: Date,
  ownDomains: Set<string>
): Promise<ReplyHit[]> {
  if (!supabase) return []
  const hits: ReplyHit[] = []
  const lock = await client.getMailboxLock('INBOX')
  try {
    const uids = ((await client.search({ since }, { uid: true })) || []) as number[]
    if (uids.length === 0) return hits

    // Cheap first pass: envelopes only. Skip bounces, our own domains, and
    // anything already recorded.
    const candidates: Array<{ uid: number; from: string; messageId: string }> = []
    for await (const msg of client.fetch(uids, { envelope: true }, { uid: true })) {
      const from = msg.envelope?.from?.[0]?.address?.toLowerCase() || ''
      const messageId = msg.envelope?.messageId || ''
      const fromDomain = from.split('@')[1] || ''
      if (!from || !messageId) continue
      if (/^(mailer-daemon|postmaster)@/.test(from) || ownDomains.has(fromDomain)) continue
      candidates.push({ uid: msg.uid, from, messageId })
    }
    if (candidates.length === 0) return hits

    const { data: known, error } = await rowsIn(candidates.map(c => c.messageId), batch => supabase!
      .from('email_replies')
      .select('message_id')
      .eq('mailbox', mailbox)
      .in('message_id', batch))
    if (error) throw error
    const knownIds = new Set((known || []).map((r: { message_id: string }) => r.message_id))

    for (const c of candidates) {
      if (knownIds.has(c.messageId)) continue
      // Only mail from someone this mailbox actually emailed counts as a reply.
      const send = await findCampaignSend(mailbox, c.from)
      if (!send) continue

      // imapflow fetches with BODY.PEEK, so this leaves the message unread.
      const message = await client.fetchOne(String(c.uid), { source: true }, { uid: true })
      if (!message || !message.source) continue
      const parsed = await simpleParser(message.source)
      const headers: Record<string, string> = {}
      for (const name of AUTO_HEADERS) {
        const value = parsed.headers.get(name)
        if (value) headers[name] = typeof value === 'string' ? value : JSON.stringify(value)
      }
      const kind = classifyReply({ headers, subject: parsed.subject, text: parsed.text })

      const { error: insertError } = await supabase.from('email_replies').insert({
        mailbox,
        message_id: c.messageId,
        campaign_id: send.campaign_id,
        from_email: c.from,
        subject: (parsed.subject || '').slice(0, 300),
        snippet: newReplyText(parsed.text || '').slice(0, 300),
        kind,
        received_at: (parsed.date || new Date()).toISOString(),
      })
      if (insertError) {
        if (insertError.code === '23505') continue // recorded by an overlapping run
        throw insertError
      }

      if (kind !== 'auto') {
        const { error: markError } = await supabase
          .from('blast_queue')
          .update({ replied_at: (parsed.date || new Date()).toISOString() })
          .eq('id', send.id)
          .is('replied_at', null)
        if (markError) throw markError
      }
      if (kind === 'unsubscribe') {
        // Same effect as the one-click link: checked before every send.
        const { error: suppressError } = await insertSuppressionItem({
          domain: mailbox.split('@')[1] || '',
          email: c.from,
          reason: 'unsubscribe',
          campaign_id: send.campaign_id,
        })
        if (suppressError) throw suppressError
      }
      hits.push({ mailbox, from: c.from, campaignId: send.campaign_id, kind })
    }
  } finally {
    lock.release()
  }
  return hits
}

export const IMAP_BATCH_CONCURRENCY = 10

/**
 * Utility to process items in fixed concurrency batches to prevent server connection saturation.
 */
export async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize)
    const chunkResults = await Promise.all(chunk.map((item) => fn(item)))
    results.push(...chunkResults)
  }
  return results
}

/**
 * Reads recent mail in every sending mailbox and records replies from leads
 * (email_replies), marks the lead's blast_queue row replied_at, keeps
 * campaigns.replied_count current, and treats "remove me"-style replies as
 * unsubscribes. Messages are never marked read or moved.
 * Mailboxes are scanned in concurrency chunks of 10 to protect Mailcow from connection saturation.
 */
export async function scanForReplies(now: Date = new Date()): Promise<ReplyScanResult> {
  const config = getSmtpConfig()
  const imapPort = Number(process.env.BOUNCE_IMAP_PORT?.trim() || '993')
  const credentials = await listMailboxCredentials()
  const since = await scanSince(now)
  const ownDomains = new Set<string>(credentials.map((c: { email: string }) => c.email.split('@')[1]).filter((d): d is string => Boolean(d)))
  const result: ReplyScanResult = { mailboxesScanned: 0, since: since.toISOString(), replies: [], errors: [] }

  await runInBatches(credentials, IMAP_BATCH_CONCURRENCY, async ({ email, password }) => {
    const client = new ImapFlow({ host: config.host, port: imapPort, secure: true, ...scannerTls(), auth: { user: email, pass: password }, logger: false })
    try {
      await client.connect()
      const mailboxHits = await scanMailbox(client, email, since, ownDomains)
      result.replies.push(...mailboxHits)
      result.mailboxesScanned++
    } catch (err) {
      result.errors.push({ mailbox: email, message: err instanceof Error ? err.message : String(err) })
    } finally {
      await client.logout().catch(() => client.close())
    }
  })

  for (const campaignId of new Set(result.replies.filter((r) => r.kind !== 'auto').map((r) => r.campaignId))) {
    try {
      await recountCampaignReplies(campaignId)
    } catch (err) {
      result.errors.push({ mailbox: '-', message: `replied_count for ${campaignId}: ${err instanceof Error ? err.message : String(err)}` })
    }
  }
  return result
}
