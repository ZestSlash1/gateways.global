import 'server-only'

import { ImapFlow } from 'imapflow'
import { supabase } from '@/lib/supabase'
import { getSeedCredential } from '@/lib/server/secrets'
import { sendMail } from '@/lib/server/mailer'

export interface SeedAccount {
  id: string
  provider: string
  email: string
  imap_host: string
  imap_port: number
  credential_ref: string
  active: boolean
  created_at?: string
}

export interface SeedPlacementResult {
  id?: string
  campaign_id: string
  seed_account_id: string
  provider: string
  landed_in: 'inbox' | 'spam' | 'not_found'
  checked_at: string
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
 * Fetches all active seed accounts from Supabase or fallback dev mock pool.
 */
export async function fetchActiveSeedAccounts(): Promise<SeedAccount[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('seed_accounts')
        .select('*')
        .eq('active', true)

      if (!error && data && data.length > 0) {
        return data as SeedAccount[]
      }
    } catch (err) {
      console.warn('[seed-pool] Could not fetch seed_accounts from Supabase:', err)
    }
  }

  // Fallback default mock pool for testing & development
  return [
    {
      id: 'seed-gmail-1',
      provider: 'Gmail',
      email: 'seed-test-1@gmail.com',
      imap_host: 'imap.gmail.com',
      imap_port: 993,
      credential_ref: 'SEED_GMAIL_PASSWORD',
      active: true,
    },
    {
      id: 'seed-outlook-1',
      provider: 'Outlook',
      email: 'seed-test-2@outlook.com',
      imap_host: 'outlook.office365.com',
      imap_port: 993,
      credential_ref: 'SEED_OUTLOOK_PASSWORD',
      active: true,
    },
    {
      id: 'seed-yahoo-1',
      provider: 'Yahoo',
      email: 'seed-test-3@yahoo.com',
      imap_host: 'imap.mail.yahoo.com',
      imap_port: 993,
      credential_ref: 'SEED_YAHOO_PASSWORD',
      active: true,
    },
  ]
}

/**
 * Injects probe sends to all active seed mailboxes tagged with X-Campaign-Id.
 * These are parallel probes and are NEVER counted against lead lists or ramp caps.
 */
export async function injectSeedProbes(input: {
  campaignId: string
  domain: string
  subject: string
  bodyTemplate: string
  sendingMailbox: string
}): Promise<{ injected: number; failed: number }> {
  const seeds = await fetchActiveSeedAccounts()
  if (seeds.length === 0) {
    return { injected: 0, failed: 0 }
  }

  let injected = 0
  let failed = 0

  for (const seed of seeds) {
    try {
      await sendMail({
        to: seed.email,
        subject: input.subject,
        html: input.bodyTemplate,
        text: input.bodyTemplate,
        from: input.sendingMailbox,
        headers: {
          'X-Campaign-Id': input.campaignId,
          'X-Seed-Probe': '1',
          'X-Seed-Account-Id': seed.id,
        },
      })
      injected++
    } catch (err) {
      console.warn(`[seed-probe] Failed to inject seed probe to ${seed.email}:`, err)
      failed++
    }
  }

  return { injected, failed }
}

/**
 * Inspects a seed mailbox via IMAP to determine if an email for campaignId
 * landed in INBOX, Spam, or not found.
 */
export async function checkSeedMailboxPlacement(
  seed: SeedAccount,
  campaignId: string
): Promise<'inbox' | 'spam' | 'not_found'> {
  const password = getSeedCredential(seed.credential_ref)
  if (!password) {
    console.warn(`[inbox-scanner] No credential resolved for seed ${seed.email} (${seed.credential_ref})`)
    return 'not_found'
  }

  const client = new ImapFlow({
    host: seed.imap_host,
    port: seed.imap_port || 993,
    secure: seed.imap_port !== 143,
    auth: {
      user: seed.email,
      pass: password,
    },
    logger: false,
    emitLogs: false,
  })

  try {
    await client.connect()

    const folders = getProviderFolders(seed.provider)

    // 1. Check INBOX folders first
    for (const folder of folders.inbox) {
      try {
        const lock = await client.getMailboxLock(folder)
        try {
          const messages = await client.search(
            { header: { 'x-campaign-id': campaignId } },
            { uid: true }
          )
          if (messages && messages.length > 0) {
            return 'inbox'
          }
        } finally {
          lock.release()
        }
      } catch {
        // Folder may not exist or error, continue to next
      }
    }

    // 2. Check Spam / Junk folders
    for (const folder of folders.spam) {
      try {
        const lock = await client.getMailboxLock(folder)
        try {
          const messages = await client.search(
            { header: { 'x-campaign-id': campaignId } },
            { uid: true }
          )
          if (messages && messages.length > 0) {
            return 'spam'
          }
        } finally {
          lock.release()
        }
      } catch {
        // Folder may not exist or error, continue to next
      }
    }

    return 'not_found'
  } catch (err) {
    console.error(`[inbox-scanner] Error connecting to ${seed.email}:`, err)
    return 'not_found'
  } finally {
    try {
      await client.logout()
    } catch {
      // ignore logout errors
    }
  }
}

/**
 * Runs placement scan across all active seed accounts for a campaign and records results.
 */
export async function runPlacementScanForCampaign(campaignId: string): Promise<SeedPlacementResult[]> {
  const seeds = await fetchActiveSeedAccounts()
  const results: SeedPlacementResult[] = []

  for (const seed of seeds) {
    const landed_in = await checkSeedMailboxPlacement(seed, campaignId)
    const result: SeedPlacementResult = {
      campaign_id: campaignId,
      seed_account_id: seed.id,
      provider: normalizeProvider(seed.provider),
      landed_in,
      checked_at: new Date().toISOString(),
    }
    results.push(result)

    if (supabase) {
      try {
        await supabase.from('inbox_placement_results').insert(result)
      } catch (err) {
        console.warn('[inbox-scanner] Failed to save placement result in Supabase:', err)
      }
    }
  }

  return results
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
        .order('checked_at', { ascending: false })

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

  // De-duplicate multiple checks per seed account (keep most recent)
  const latestBySeed = new Map<string, SeedPlacementResult>()
  for (const r of results) {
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
    displayString: `${overallPercentage}% (${totalInbox}/${totalChecked} seeds)`,
    byProvider: providerMetrics,
    status: 'complete',
  }
}
