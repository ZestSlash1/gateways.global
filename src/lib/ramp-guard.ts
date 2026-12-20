import { allRows } from '@/lib/postgrest'
import { supabase, fetchCampaigns, fetchSendStats, fetchMailboxes } from './supabase'

export interface RampCapResult {
  cap: number
  rampDay: number
}

export interface CheckSendAllowedResult {
  allowed: number
  blocked: number
  reason?: string
}

// Graduated ramp schedule table (fallback / benchmark)
export const GRADUATED_RAMP_SCHEDULE: Record<number, number> = {
  1: 500,
  2: 1000,
  3: 1800,
  4: 2500,
  5: 3500,
  6: 5000,
  7: 6500,
  8: 8000,
  9: 10000,
  10: 12000,
  11: 14000,
  12: 16000,
  13: 18000,
  14: 20000,
}

/**
 * Warmup state of the mailboxes that can send (not paused). sent_today only
 * counts when last_sent_date is today: the counter is rolled over lazily on
 * the next send. Returns null if Supabase couldn't be read.
 */
export async function getSendingMailboxUsage(): Promise<{ cap: number; rampDay: number; sentToday: number } | null> {
  if (!supabase) return null
  const [mbRes, wuRes] = await Promise.all([
    allRows(supabase.from('mailboxes').select('email, status')),
    allRows(supabase.from('mailbox_warmup').select('mailbox, daily_cap, ramp_day, sent_today, last_sent_date'), 'mailbox'),
  ])
  if (mbRes.error || wuRes.error) {
    console.error('[ramp-guard] Could not read mailbox warmup state:', mbRes.error || wuRes.error)
    return null
  }
  const sending = new Set(
    (mbRes.data || [])
      .filter((m: { status: string }) => m.status !== 'paused')
      .map((m: { email: string }) => m.email.toLowerCase())
  )
  const today = new Date().toISOString().slice(0, 10)
  const rows = (wuRes.data || []).filter((w: { mailbox: string }) => sending.has(w.mailbox.toLowerCase())) as Array<{
    daily_cap: number | null
    ramp_day: number | null
    sent_today: number | null
    last_sent_date: string | null
  }>
  return {
    cap: rows.reduce((sum, w) => sum + (w.daily_cap || 0), 0),
    rampDay: rows.reduce((max, w) => Math.max(max, w.ramp_day || 0), 0),
    sentToday: rows.reduce((sum, w) => sum + (w.last_sent_date === today ? w.sent_today || 0 : 0), 0),
  }
}

/**
 * Today's workspace send cap: the sum of the per-mailbox warmup caps
 * (mailbox_warmup.daily_cap) of every mailbox that isn't paused -- the same
 * caps the sender enforces. This used to read campaigns.daily_target, and
 * with no campaign fell through to a 500 -> 20,000/day table that had
 * nothing to do with what the sender actually allows.
 */
export async function getTodaysCap(domain: string): Promise<RampCapResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()

  if (supabase) {
    const usage = await getSendingMailboxUsage()
    if (usage) return { cap: usage.cap, rampDay: usage.rampDay }
  }

  // Fallback: check campaigns via fetchCampaigns
  const campaigns = await fetchCampaigns(normalizedDomain)
  const activeCampaign = campaigns.find((c) => c.status === 'running') || campaigns[0]

  // Default ramp day 4 if active campaign exists, or 1
  const rampDay = activeCampaign ? 4 : 1
  const cap = GRADUATED_RAMP_SCHEDULE[rampDay] || 2500

  return {
    cap: Math.max(cap, 50),
    rampDay,
  }
}

/**
 * Checks whether requested email send count is permitted under today's remaining cap.
 * Computes remainingCap = Math.max(0, cap - alreadySentToday).
 * Returns { allowed, blocked, reason }.
 */
export async function checkSendAllowed(
  domain: string,
  requestedCount: number
): Promise<CheckSendAllowedResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  const safeRequested = Math.max(0, Math.floor(requestedCount || 0))

  const { cap, rampDay } = await getTodaysCap(normalizedDomain)

  // Compute already dispatched count today
  let alreadySentToday = 0

  if (supabase) {
    alreadySentToday = (await getSendingMailboxUsage())?.sentToday ?? 0
  } else {
    // Offline / fallback calculation:
    // Check mailboxes for domain (if any configured/returned)
    const mailboxes = await fetchMailboxes(normalizedDomain)
    if (mailboxes && mailboxes.length > 0) {
      alreadySentToday = mailboxes.reduce((sum, m) => sum + (m.sent_today || 0), 0)
    } else {
      // Check if send_stats has today's record
      const todayIso = new Date().toISOString().slice(0, 10)
      const stats = await fetchSendStats(normalizedDomain)
      const todayStat = stats.find((s) => s.created_at && s.created_at.startsWith(todayIso))
      if (todayStat) {
        alreadySentToday = todayStat.sent_count || 0
      } else {
        // In fallback mode where active campaign is running on gateways.global,
        // use active campaign sentCount or 0 for fresh domains
        const campaigns = await fetchCampaigns(normalizedDomain)
        const active = campaigns.find((c) => c.status === 'running')
        if (active && active.domain === normalizedDomain) {
          alreadySentToday = active.sentCount || 0
        } else {
          alreadySentToday = 0
        }
      }
    }
  }

  const remainingCap = Math.max(0, cap - alreadySentToday)
  const allowed = Math.min(safeRequested, remainingCap)
  const blocked = Math.max(0, safeRequested - allowed)

  let reason: string | undefined
  if (blocked > 0) {
    if (remainingCap === 0) {
      reason = `Today's ramp cap of ${cap} for ${normalizedDomain} (Day ${rampDay}) is completely exhausted (dispatched: ${alreadySentToday}).`
    } else {
      reason = `Requested ${safeRequested} exceeds today's remaining cap of ${remainingCap} (daily cap ${cap}, already sent ${alreadySentToday}).`
    }
  }

  return {
    allowed,
    blocked,
    reason,
  }
}
