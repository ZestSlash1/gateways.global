import { supabase } from './supabase'

export interface WarmupCapResult {
  cap: number
  rampDay: number
  sentToday: number
}

export interface CheckWarmupAllowedResult {
  allowed: number
  blocked: number
  remaining: number
  reason?: string
  cap: number
  rampDay: number
  sentToday: number
}

export interface MailboxWarmupRecord {
  mailbox: string
  started_at: string
  ramp_day: number
  daily_cap: number
  sent_today: number
  last_sent_date: string | null
  updated_at?: string
}

// High-volume cold mailbox warmup schedule scaling up to 30,000 emails/day
export const WARMUP_RAMP_SCHEDULE: Record<number, number> = {
  1: 20,
  2: 20,
  3: 50,
  4: 50,
  5: 100,
  6: 100,
  7: 100,
  8: 200,
  9: 200,
  10: 200,
  11: 500,
  12: 500,
  13: 750,
  14: 1000,
  15: 1500,
  16: 2000,
  17: 3000,
  18: 4500,
  19: 6000,
  20: 8000,
  21: 11000,
  22: 15000,
  23: 20000,
  24: 25000,
  25: 30000,
}

export function getCapForRampDay(rampDay: number): number {
  if (rampDay <= 0) return 20
  if (rampDay in WARMUP_RAMP_SCHEDULE) {
    return WARMUP_RAMP_SCHEDULE[rampDay]
  }
  if (rampDay > 25) {
    return 30000
  }
  return 1000
}

// In-memory fallback / test state store
const fallbackStore = new Map<string, MailboxWarmupRecord>()

export function _resetWarmupStateForTesting(initialRecords?: MailboxWarmupRecord[]) {
  fallbackStore.clear()
  if (initialRecords) {
    for (const r of initialRecords) {
      fallbackStore.set(r.mailbox.toLowerCase().trim(), { ...r })
    }
  }
}

export function _getWarmupStateForTesting(mailbox: string): MailboxWarmupRecord | undefined {
  return fallbackStore.get(mailbox.toLowerCase().trim())
}

/**
 * Returns today's ISO date string (YYYY-MM-DD).
 */
function getTodayIso(overrideDate?: string): string {
  if (overrideDate) return overrideDate
  return new Date().toISOString().slice(0, 10)
}

/**
 * Reads mailbox_warmup row. If sent_today's date != today, reset sent_today to 0
 * and advance ramp_day by 1 if mail was sent on that prior day.
 */
export async function getTodaysWarmupCap(
  mailbox: string,
  overrideDate?: string
): Promise<WarmupCapResult> {
  const normalizedMailbox = (mailbox || 'dispatch@gateways.global').toLowerCase().trim()
  const todayIso = getTodayIso(overrideDate)

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('mailbox_warmup')
        .select('*')
        .eq('mailbox', normalizedMailbox)
        .limit(1)

      if (!error && data && data.length > 0) {
        let row = data[0] as MailboxWarmupRecord
        let rampDay = row.ramp_day ?? 1
        let dailyCap = row.daily_cap ?? getCapForRampDay(rampDay)
        let sentToday = row.sent_today ?? 0
        const lastSentDate = row.last_sent_date

        if (lastSentDate && lastSentDate !== todayIso) {
          // New day detected
          if (sentToday > 0) {
            // Mail was sent on the previous active day: advance ramp day
            rampDay += 1
            dailyCap = getCapForRampDay(rampDay)
          }
          sentToday = 0

          // Update record in Supabase
          await supabase
            .from('mailbox_warmup')
            .update({
              ramp_day: rampDay,
              daily_cap: dailyCap,
              sent_today: 0,
              updated_at: new Date().toISOString(),
            })
            .eq('mailbox', normalizedMailbox)
        }

        return { cap: dailyCap, rampDay, sentToday }
      } else {
        // Mailbox row doesn't exist yet: insert default Day 1 row
        const newRecord: MailboxWarmupRecord = {
          mailbox: normalizedMailbox,
          started_at: new Date().toISOString(),
          ramp_day: 1,
          daily_cap: 20,
          sent_today: 0,
          last_sent_date: null,
          updated_at: new Date().toISOString(),
        }

        await supabase.from('mailbox_warmup').insert([newRecord])
        return { cap: 20, rampDay: 1, sentToday: 0 }
      }
    } catch (err) {
      console.error('[warmup-guard] Supabase query error, falling back to local store:', err)
    }
  }

  // Fallback in-memory logic
  let record = fallbackStore.get(normalizedMailbox)
  if (!record) {
    record = {
      mailbox: normalizedMailbox,
      started_at: new Date().toISOString(),
      ramp_day: 1,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: null,
      updated_at: new Date().toISOString(),
    }
    fallbackStore.set(normalizedMailbox, record)
  }

  if (record.last_sent_date && record.last_sent_date !== todayIso) {
    if (record.sent_today > 0) {
      record.ramp_day += 1
      record.daily_cap = getCapForRampDay(record.ramp_day)
    }
    record.sent_today = 0
    record.updated_at = new Date().toISOString()
  }

  return {
    cap: record.daily_cap,
    rampDay: record.ramp_day,
    sentToday: record.sent_today,
  }
}

/**
 * Checks whether requested email send count is permitted under today's mailbox warmup cap.
 * allowed = min(requestedCount, cap - sent_today). Never returns more than remaining cap.
 */
export async function checkWarmupAllowed(
  mailbox: string,
  requestedCount: number,
  overrideDate?: string
): Promise<CheckWarmupAllowedResult> {
  const normalizedMailbox = (mailbox || 'dispatch@gateways.global').toLowerCase().trim()
  const safeRequested = Math.max(0, Math.floor(requestedCount || 0))

  const { cap, rampDay, sentToday } = await getTodaysWarmupCap(normalizedMailbox, overrideDate)

  const remainingCap = Math.max(0, cap - sentToday)
  const allowed = Math.min(safeRequested, remainingCap)
  const blocked = Math.max(0, safeRequested - allowed)

  let reason: string | undefined
  if (blocked > 0) {
    if (remainingCap === 0) {
      reason = `Today's warmup cap of ${cap} for ${normalizedMailbox} (Day ${rampDay}) is completely exhausted (${sentToday} sent today).`
    } else {
      reason = `Only ${allowed} of ${safeRequested} can send today (Day ${rampDay} warmup cap ${cap}, ${sentToday} already sent) — remainder of ${blocked} queued for tomorrow.`
    }
  }

  return {
    allowed,
    blocked,
    remaining: remainingCap,
    reason,
    cap,
    rampDay,
    sentToday,
  }
}

/**
 * Records sent email count against the mailbox warmup quota.
 * Increments sent_today by `sentCount` and marks last_sent_date as today.
 */
export async function recordWarmupSent(
  mailbox: string,
  sentCount: number,
  overrideDate?: string
): Promise<void> {
  const normalizedMailbox = (mailbox || 'dispatch@gateways.global').toLowerCase().trim()
  const count = Math.max(0, Math.floor(sentCount || 0))
  if (count === 0) return

  const todayIso = getTodayIso(overrideDate)

  if (supabase) {
    try {
      const { data } = await supabase
        .from('mailbox_warmup')
        .select('*')
        .eq('mailbox', normalizedMailbox)
        .limit(1)

      if (data && data.length > 0) {
        const row = data[0] as MailboxWarmupRecord
        const newSentToday = (row.sent_today || 0) + count
        await supabase
          .from('mailbox_warmup')
          .update({
            sent_today: newSentToday,
            last_sent_date: todayIso,
            updated_at: new Date().toISOString(),
          })
          .eq('mailbox', normalizedMailbox)

        // Also sync mailboxes table if present
        await supabase
          .from('mailboxes')
          .update({
            sent_today: newSentToday,
          })
          .eq('email', normalizedMailbox)
        return
      }
    } catch (err) {
      console.error('[warmup-guard] Error recording sent in Supabase:', err)
    }
  }

  // Fallback in-memory
  let record = fallbackStore.get(normalizedMailbox)
  if (!record) {
    record = {
      mailbox: normalizedMailbox,
      started_at: new Date().toISOString(),
      ramp_day: 1,
      daily_cap: 20,
      sent_today: 0,
      last_sent_date: todayIso,
      updated_at: new Date().toISOString(),
    }
    fallbackStore.set(normalizedMailbox, record)
  }

  record.sent_today += count
  record.last_sent_date = todayIso
  record.updated_at = new Date().toISOString()
}
