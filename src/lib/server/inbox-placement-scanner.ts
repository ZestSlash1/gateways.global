import 'server-only'
import { refreshLinkDomains } from '@/lib/server/unsubscribe-link'

import { ImapFlow } from 'imapflow'
import { supabase } from '@/lib/supabase'
import { getSeedCredential } from '@/lib/server/secrets'
import { sendMail } from '@/lib/server/mailer'
import { renderCampaignEmail } from '@/lib/server/blast-worker'
import { checkWarmupAllowed, recordWarmupSent } from '@/lib/warmup-guard'

export interface SeedAccount {
  id: string
  provider: string
  email: string
  imap_host: string
  imap_port: number
  credential_ref: string
  active: boolean
  created_at?: string
  app_password?: string | null
  auth_type?: 'password' | 'oauth2'
  oauth_token?: string | null
}

export interface SeedPlacementResult {
  id?: string
  campaign_id: string
  seed_account_id: string
  provider: string
  landed_in: 'inbox' | 'spam' | 'not_found' | 'pending'
  checked_at: string | null
  /** Gmail tab for inbox hits: primary, promotions, updates, social, forums. */
  gmail_category?: string | null
  message_id?: string | null
  sending_mailbox?: string | null
  sent_at?: string | null
}

export interface ProviderPlacementMetric {
  provider: string
  inboxCount: number
  spamCount: number
  notFoundCount: number
  totalChecked: number
  inboxPercentage: number // e.g. 92
  displayString: string // e.g. "92% (11/12 seeds)"
}

export interface PlacementSummary {
  overallPercentage: number | null
  totalInbox: number
  totalChecked: number
  displayString: string // e.g. "92% (11/12 seeds)" or "Pending" / "No seed accounts configured"
  byProvider: Record<string, ProviderPlacementMetric>
  /** Inbox hits that Gmail filed under the Promotions tab. */
  promotionsCount?: number
  status: 'pending' | 'no_seeds' | 'complete'
}

/**
 * Normalizes provider name string (e.g. 'gmail' -> 'Gmail', 'office365' -> 'Outlook')
 */
export function normalizeProvider(providerStr: string): string {
  const norm = (providerStr || '').toLowerCase().trim()
  if (norm.includes('gmail') || norm.includes('google')) return 'Gmail'
  if (norm.includes('outlook') || norm.includes('microsoft') || norm.includes('office') || norm.includes('hotmail')) {
    return 'Outlook'
  }
  if (norm.includes('yahoo') || norm.includes('aol')) return 'Yahoo'
  if (!providerStr) return 'Other'
  return providerStr.charAt(0).toUpperCase() + providerStr.slice(1)
}

/**
 * Returns candidate folder paths to check for inbox vs spam by provider.
 */
export function getProviderFolders(provider: string): { inbox: string[]; spam: string[] } {
  const norm = (provider || '').toLowerCase().trim()
  if (norm.includes('gmail') || norm.includes('google')) {
    return {
      inbox: ['INBOX'],
      spam: ['[Gmail]/Spam', '[Google Mail]/Spam', 'Spam', 'Junk'],
    }
  }
  if (norm.includes('outlook') || norm.includes('microsoft') || norm.includes('hotmail')) {
    return {
      inbox: ['INBOX'],
      spam: ['Junk Email', 'Junk', 'Spam'],
    }
  }
  if (norm.includes('yahoo')) {
    return {
      inbox: ['INBOX'],
      spam: ['Bulk Mail', 'Bulk', 'Spam'],
    }
  }
  return {
    inbox: ['INBOX'],
    spam: ['Spam', 'Junk', 'Junk Email', 'Bulk Mail', 'Bulk'],
  }
}

/**
 * Classifies a folder path into 'inbox', 'spam', or 'other'.
 */
export function classifyFolder(folderPath: string): 'inbox' | 'spam' | 'other' {
  const normalized = (folderPath || '').trim().toLowerCase()
  if (normalized === 'inbox') {
    return 'inbox'
  }
  const spamKeywords = [
    'spam',
    'junk',
    'junk email',
    'bulk mail',
    'bulk',
    '[gmail]/spam',
    '[gmail]/junk',
    '[google mail]/spam',
  ]
  if (spamKeywords.some((keyword) => normalized === keyword || normalized.endsWith('/' + keyword))) {
    return 'spam'
  }
  return 'other'
}

/**
 * Fetches all active seed accounts from Supabase. Returns an empty list when
 * none are configured -- callers already treat that as "no seeds" (placement
 * shows "No seed accounts configured" and no probes go out).
 *
 * This used to fall back to three hardcoded addresses (seed-test-1@gmail.com,
 * seed-test-2@outlook.com, seed-test-3@yahoo.com). Since injectSeedProbes()
 * runs on every real launch, production mailed each campaign to them: hard
 * bounces at Gmail and Outlook (hurting reputation with exactly the providers
 * that matter) and full campaign copies delivered to a stranger's Yahoo inbox.
 */
export async function fetchActiveSeedAccounts(): Promise<SeedAccount[]> {
  if (!supabase) return []
  try {
    const { data, error } = await supabase
      .from('seed_accounts')
      .select('*')
      .eq('active', true)

    if (error) {
      console.warn('[seed-pool] Could not fetch seed_accounts from Supabase:', error)
      return []
    }
    return (data as SeedAccount[]) || []
  } catch (err) {
    console.warn('[seed-pool] Could not fetch seed_accounts from Supabase:', err)
    return []
  }
}

export interface PlacementProbeCampaign {
  id: string
  subject: string
  body_template: string
  throttling?: { selectedMailboxes?: string[]; trackOpens?: boolean } | null
}

/**
 * Picks which pool mailbox sends to which seed today. Rotates daily so that,
 * over consecutive days, every mailbox (and so both sending domains) gets
 * tested against every seed, instead of always probing from pool[0].
 */
export function pickProbeMailboxes(pool: string[], seedCount: number, now: Date = new Date()): string[] {
  const sorted = [...pool].sort()
  if (sorted.length === 0) return []
  const day = Math.floor(now.getTime() / 86_400_000)
  return Array.from({ length: seedCount }, (_, i) => sorted[(day * seedCount + i) % sorted.length])
}

/**
 * Sends one copy of the campaign to every active seed inbox, rendered exactly
 * like lead mail (renderCampaignEmail: merge fields, signed unsubscribe link,
 * one-click headers, tracking) with no probe-specific headers, so Gmail judges
 * it the same way. Each probe is a real send: it counts against the sending
 * mailbox's warmup cap and is skipped if that cap is used up. The returned
 * Message-ID is what checkPendingProbes() later searches the seed for.
 */
export async function sendPlacementProbes(
  campaign: PlacementProbeCampaign
): Promise<{ sent: number; failed: number; skipped: number }> {
  const seeds = await fetchActiveSeedAccounts()
  const result = { sent: 0, failed: 0, skipped: 0 }
  if (seeds.length === 0 || !supabase) return result
  await refreshLinkDomains()

  const selected = (campaign.throttling?.selectedMailboxes || []).map((m) => m.toLowerCase().trim())
  const { data: paused, error: pausedError } = await supabase.from('mailboxes').select('email').eq('status', 'paused')
  if (pausedError) throw pausedError
  const pausedSet = new Set((paused || []).map((r: { email: string }) => r.email.toLowerCase()))
  const senders = pickProbeMailboxes(selected.filter((m) => !pausedSet.has(m)), seeds.length)
  if (senders.length === 0) {
    result.skipped = seeds.length
    return result
  }

  for (const [i, seed] of seeds.entries()) {
    const mailbox = senders[i]
    // Don't spend a real send on a seed we can't read back (Outlook.com has
    // turned off password IMAP, so those seeds fail here until moved to OAuth).
    if (!(await canReadSeed(seed))) {
      result.skipped++
      continue
    }
    const allowance = await checkWarmupAllowed(mailbox, 1, undefined, { purpose: 'probe' })
    if (allowance.allowed < 1) {
      result.skipped++
      continue
    }
    try {
      const rendered = renderCampaignEmail({
        campaignId: campaign.id,
        subject: campaign.subject,
        bodyTemplate: campaign.body_template,
        recipientEmail: seed.email,
        mergeData: { email: seed.email },
        sendingMailbox: mailbox,
        trackOpens: campaign.throttling?.trackOpens,
      })
      const info = await sendMail({ to: seed.email, from: mailbox, ...rendered })
      await recordWarmupSent(mailbox, 1)
      const { error } = await supabase.from('inbox_placement_results').insert({
        campaign_id: campaign.id,
        seed_account_id: seed.id,
        provider: normalizeProvider(seed.provider),
        landed_in: 'pending',
        message_id: info.messageId,
        sending_mailbox: mailbox,
        sent_at: new Date().toISOString(),
        checked_at: null,
      })
      if (error) throw error
      result.sent++
    } catch (err) {
      console.error(`[placement] Probe to ${seed.email} from ${mailbox} failed:`, err)
      result.failed++
    }
  }
  return result
}

/**
 * Daily placement test per sending domain, from the domain's own mailboxes,
 * using the latest campaign's copy. Placement is a property of the domain:
 * campaign probes only cover domains in a running campaign's pool, so a new
 * (aging) domain or one left out of the campaign would never be measured --
 * and the ramp only grows on tests that reach the inbox.
 */
export async function sendDomainProbes(
  domain: string,
  copy: PlacementProbeCampaign
): Promise<{ domain: string; sent: number; failed: number; skipped: number; mailboxes: number }> {
  if (!supabase) return { domain, sent: 0, failed: 0, skipped: 0, mailboxes: 0 }
  const { data, error } = await supabase.from('mailboxes').select('email, status').ilike('email', `%@${domain}`)
  if (error) throw error
  const mailboxes = (data || []).filter((m: { status: string }) => m.status !== 'paused').map((m: { email: string }) => m.email.toLowerCase())
  if (mailboxes.length === 0) return { domain, sent: 0, failed: 0, skipped: 0, mailboxes: 0 }
  const result = await sendPlacementProbes({ ...copy, throttling: { ...(copy.throttling || {}), selectedMailboxes: mailboxes } })
  return { domain, ...result, mailboxes: mailboxes.length }
}

function seedClient(seed: SeedAccount): ImapFlow {
  const password = seed.app_password?.trim() || getSeedCredential(seed.credential_ref)
  return new ImapFlow({
    host: seed.imap_host,
    port: seed.imap_port || 993,
    secure: seed.imap_port !== 143,
    auth: { user: seed.email, pass: password || '' },
    logger: false,
  })
}

async function canReadSeed(seed: SeedAccount): Promise<boolean> {
  const client = seedClient(seed)
  try {
    await client.connect()
    return true
  } catch (err) {
    console.warn(`[placement] Skipping seed ${seed.email}: IMAP login failed:`, err instanceof Error ? err.message : err)
    return false
  } finally {
    await client.logout().catch(() => {})
  }
}

/** Wait this long after sending before looking, so the message has time to arrive. */
const PROBE_MIN_AGE_MS = 10 * 60 * 1000
/** A probe still missing after this long is recorded as not_found. */
const PROBE_GIVE_UP_MS = 24 * 60 * 60 * 1000

type ProbeLocation = { landed_in: 'inbox' | 'spam'; gmail_category: string | null } | null

async function locateMessage(client: ImapFlow, seed: SeedAccount, messageId: string): Promise<ProbeLocation> {
  const isGmail = normalizeProvider(seed.provider) === 'Gmail'
  const bareId = messageId.replace(/^<|>$/g, '')
  const folders = getProviderFolders(seed.provider)
  const search = async (extra = ''): Promise<number[]> =>
    ((isGmail
      ? await client.search({ gmraw: `rfc822msgid:${bareId}${extra}` }, { uid: true })
      : await client.search({ header: { 'message-id': bareId } }, { uid: true })) || []) as number[]

  const places = [
    ['inbox', folders.inbox],
    ['spam', folders.spam],
  ] as const
  for (const [landed_in, paths] of places) {
    for (const path of paths) {
      let lock
      try {
        lock = await client.getMailboxLock(path)
      } catch {
        continue // folder doesn't exist for this account
      }
      try {
        if ((await search()).length === 0) continue
        let gmail_category: string | null = null
        if (isGmail && landed_in === 'inbox') {
          gmail_category = 'primary'
          for (const cat of ['promotions', 'updates', 'social', 'forums']) {
            if ((await search(` category:${cat}`)).length > 0) {
              gmail_category = cat
              break
            }
          }
        }
        return { landed_in, gmail_category }
      } finally {
        lock.release()
      }
    }
  }
  return null
}

/**
 * Looks up every pending probe in its seed inbox (one IMAP login per seed)
 * and records inbox/spam (+ Gmail tab). A seed whose login fails leaves its
 * probes pending rather than recording a false not_found.
 */
export async function checkPendingProbes(
  now: Date = new Date()
): Promise<{ checked: number; resolved: number; loginFailures: string[] }> {
  const out = { checked: 0, resolved: 0, loginFailures: [] as string[] }
  if (!supabase) return out

  const { data: pending, error } = await supabase
    .from('inbox_placement_results')
    .select('id, seed_account_id, message_id, sent_at')
    .eq('landed_in', 'pending')
    .lt('sent_at', new Date(now.getTime() - PROBE_MIN_AGE_MS).toISOString())
  if (error) throw error
  if (!pending || pending.length === 0) return out

  const seeds = new Map((await fetchActiveSeedAccounts()).map((s) => [s.id, s]))
  const bySeed = new Map<string, typeof pending>()
  for (const row of pending) {
    const list = bySeed.get(row.seed_account_id) || []
    list.push(row)
    bySeed.set(row.seed_account_id, list)
  }

  for (const [seedId, rows] of bySeed) {
    const seed = seeds.get(seedId)
    if (!seed) continue
    const client = seedClient(seed)
    try {
      await client.connect()
    } catch (err) {
      console.error(`[placement] IMAP login failed for seed ${seed.email}:`, err)
      out.loginFailures.push(seed.email)
      continue
    }
    try {
      for (const row of rows) {
        out.checked++
        const found = await locateMessage(client, seed, row.message_id)
        const expired = now.getTime() - new Date(row.sent_at).getTime() > PROBE_GIVE_UP_MS
        if (!found && !expired) continue
        const { error: updateError } = await supabase
          .from('inbox_placement_results')
          .update({
            landed_in: found ? found.landed_in : 'not_found',
            gmail_category: found?.gmail_category ?? null,
            checked_at: now.toISOString(),
          })
          .eq('id', row.id)
        if (updateError) throw updateError
        out.resolved++
      }
    } finally {
      await client.logout().catch(() => {})
    }
  }
  return out
}

/**
 * Fetches recorded placement results for a campaign and computes summary metrics.
 */
export async function getCampaignPlacementMetrics(campaignId: string): Promise<PlacementSummary> {
  const seeds = await fetchActiveSeedAccounts()
  const hasConfiguredSeeds = seeds.length > 0

  if (!hasConfiguredSeeds) {
    return calculatePlacementMetrics([], false)
  }

  let results: SeedPlacementResult[] = []

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('inbox_placement_results')
        .select('*')
        .eq('campaign_id', campaignId)
        .order('checked_at', { ascending: false, nullsFirst: false })

      if (!error && data) {
        results = data as SeedPlacementResult[]
      }
    } catch (err) {
      console.warn('[inbox-scanner] Error reading inbox_placement_results:', err)
    }
  }

  return calculatePlacementMetrics(results, hasConfiguredSeeds)
}

/**
 * Pure calculation function for seed placement metrics.
 */
export function calculatePlacementMetrics(
  results: SeedPlacementResult[],
  hasConfiguredSeeds: boolean
): PlacementSummary {
  if (!hasConfiguredSeeds) {
    return {
      overallPercentage: null,
      totalInbox: 0,
      totalChecked: 0,
      displayString: 'No seed accounts configured',
      byProvider: {},
      status: 'no_seeds',
    }
  }

  // De-duplicate multiple checks per seed account (keep most recent). Probes
  // still waiting to be looked up don't replace the last known result.
  const latestBySeed = new Map<string, SeedPlacementResult>()
  for (const r of results) {
    if (r.landed_in === 'pending') continue
    if (!latestBySeed.has(r.seed_account_id)) {
      latestBySeed.set(r.seed_account_id, r)
    }
  }

  const latestResults = Array.from(latestBySeed.values())
  const validChecks = latestResults.filter((r) => r.landed_in === 'inbox' || r.landed_in === 'spam')

  if (validChecks.length === 0) {
    return {
      overallPercentage: null,
      totalInbox: 0,
      totalChecked: 0,
      displayString: 'Pending',
      byProvider: {},
      status: 'pending',
    }
  }

  const byProvider: Record<string, { inbox: number; spam: number; notFound: number; total: number }> = {}
  let totalInbox = 0

  for (const r of latestResults) {
    const p = normalizeProvider(r.provider)
    if (!byProvider[p]) {
      byProvider[p] = { inbox: 0, spam: 0, notFound: 0, total: 0 }
    }
    if (r.landed_in === 'inbox') {
      byProvider[p].inbox++
      byProvider[p].total++
      totalInbox++
    } else if (r.landed_in === 'spam') {
      byProvider[p].spam++
      byProvider[p].total++
    } else {
      byProvider[p].notFound++
    }
  }

  const totalChecked = validChecks.length
  const overallPercentage = totalChecked > 0 ? Math.round((totalInbox / totalChecked) * 100) : 0
  // Gmail's Promotions tab is technically the inbox, but cold mail there is rarely read.
  const promotionsCount = latestResults.filter((r) => r.landed_in === 'inbox' && r.gmail_category === 'promotions').length

  const providerMetrics: Record<string, ProviderPlacementMetric> = {}
  for (const [provider, stats] of Object.entries(byProvider)) {
    const pTotal = stats.inbox + stats.spam
    const pct = pTotal > 0 ? Math.round((stats.inbox / pTotal) * 100) : 0
    providerMetrics[provider] = {
      provider,
      inboxCount: stats.inbox,
      spamCount: stats.spam,
      notFoundCount: stats.notFound,
      totalChecked: pTotal,
      inboxPercentage: pct,
      displayString: `${pct}% (${stats.inbox}/${pTotal} seeds)`,
    }
  }

  return {
    overallPercentage,
    totalInbox,
    totalChecked,
    displayString:
      `${overallPercentage}% (${totalInbox}/${totalChecked} seeds)` +
      (promotionsCount > 0 ? `, ${promotionsCount} in Promotions` : ''),
    byProvider: providerMetrics,
    promotionsCount,
    status: 'complete',
  }
}
