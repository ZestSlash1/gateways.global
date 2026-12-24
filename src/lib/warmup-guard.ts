import { allRows } from '@/lib/postgrest'
import { supabase } from './supabase'
import { domainSendGate, type SendingDomainRecord } from './domain-ramp'

/**
 * Cold-outreach ramp. Sized per mailbox: to send more, add mailboxes (and
 * sending domains), don't raise the ceiling. The previous ramp started at
 * 250/day, doubled on every clean day and topped out at 25,000/day per
 * mailbox -- day 4 of it let one mailbox send ~1,150 cold emails, and Gmail
 * started rejecting gateways.global for "very low reputation of the sending
 * domain" (550 5.7.1).
 */
export const WARMUP_START_CAP = 20
export const WARMUP_TARGET_CAP = 150
export const WARMUP_FLOOR_CAP = 10
const WARMUP_GROWTH = 1.2
const WARMUP_MIN_STEP = 5

// Domain state (resting, aging, ...) and the per-domain daily cap live in the
// sending_domains table (see src/lib/domain-ramp.ts); they used to be the
// hard-coded RESTING_DOMAINS / DOMAIN_MAX_DAILY_VOLUME here, and only the
// campaign launch checked them -- the blast worker didn't.

/** The cap after one more clean sending day (same rule as calculateAdaptiveRamp). */
export function nextCleanDayCap(cap: number, targetCap: number = WARMUP_TARGET_CAP): number {
  return Math.min(Math.max(Math.round(cap * WARMUP_GROWTH), cap + WARMUP_MIN_STEP), targetCap)
}

/**
 * Daily caps a fresh mailbox moves through: index = clean sending days so far.
 * ramp_day counts calendar days (it advances on days with no sends too), so
 * the schedule position has to come from the cap, not from ramp_day.
 */
export function warmupScheduleCaps(
  startCap: number = WARMUP_START_CAP,
  targetCap: number = WARMUP_TARGET_CAP
): number[] {
  const caps = [startCap]
  while (caps[caps.length - 1] < targetCap) caps.push(nextCleanDayCap(caps[caps.length - 1], targetCap))
  return caps
}

export interface WarmupCapResult {
  cap: number
  rampDay: number
  sentToday: number
  targetCap: number
  bouncesYesterday: number
  complaintsYesterday: number
  sentYesterday: number
  consecutiveCleanDays: number
  bounceRateYesterday: number
  complaintRateYesterday: number
}

export interface CheckWarmupAllowedResult {
  allowed: number
  blocked: number
  remaining: number
  reason?: string
  cap: number
  rampDay: number
  sentToday: number
  /** True when the domain itself may not send cold mail (resting, aging, unregistered, ...). */
  domainBlocked?: boolean
  /** What's left of the domain's daily cap across all its mailboxes, when a domain cap applies. */
  domainRemaining?: number
}

export interface MailboxWarmupRecord {
  mailbox: string
  started_at: string
  ramp_day: number
  daily_cap: number
  target_cap: number
  sent_today: number
  bounces_today: number
  complaints_today: number
  bounces_yesterday: number
  complaints_yesterday: number
  sent_yesterday: number
  consecutive_clean_days: number
  last_sent_date: string | null
  updated_at?: string
}

export interface AdaptiveRampInput {
  daily_cap: number
  target_cap: number
  sent_yesterday: number
  bounces_yesterday: number
  complaints_yesterday: number
  consecutive_clean_days: number
  ramp_day: number
}

export interface AdaptiveRampResult {
  new_cap: number
  new_ramp_day: number
  new_consecutive_clean_days: number
  is_rollback: boolean
  rollback_reason?: string
  bounce_rate: number
  complaint_rate: number
  growth_factor: number
}

export interface AdvanceWarmupResult {
  mailbox: string
  old_cap: number
  new_cap: number
  ramp_day: number
  is_rollback: boolean
  action: 'warmup_advance' | 'warmup_rollback' | 'warmup_hold' | 'already_advanced'
  reason?: string
  detail: Record<string, unknown>
}

export interface StepBackRampInput {
  daily_cap: number
  ramp_day: number
  target_day?: number
}

export interface StepBackRampResult {
  new_cap: number
  new_ramp_day: number
}

export interface StepBackWarmupResult {
  mailbox: string
  old_cap: number
  new_cap: number
  old_ramp_day: number
  new_ramp_day: number
  action: 'warmup_step_back'
  detail: Record<string, unknown>
}

/**
 * Calculates reverted daily_cap and ramp_day when stepping back one or more ramp days.
 */
export function calculateStepBackRamp(input: StepBackRampInput): StepBackRampResult {
  const { daily_cap, ramp_day, target_day } = input
  const new_ramp_day = Math.max(
    1,
    Math.min(ramp_day - 1, target_day !== undefined ? Math.floor(target_day) : ramp_day - 1)
  )

  if (ramp_day <= 1 || new_ramp_day === ramp_day) {
    return {
      new_cap: Math.max(WARMUP_FLOOR_CAP, Math.min(daily_cap, WARMUP_START_CAP)),
      new_ramp_day: 1,
    }
  }

  const steps = ramp_day - new_ramp_day
  let curr_cap = daily_cap

  for (let i = 0; i < steps; i++) {
    const dayAtStep = ramp_day - i - 1
    curr_cap = dayAtStep === 1 ? WARMUP_START_CAP : Math.round(curr_cap / WARMUP_GROWTH)
  }

  return {
    new_cap: Math.max(WARMUP_FLOOR_CAP, curr_cap),
    new_ramp_day,
  }
}


/**
 * B.1a Adaptive Ramp Algorithm:
 * Cap adjusts daily based on the previous day's real metrics.
 * - If sent_yesterday == 0: hold cap (no data yet)
 * - If bounce_rate > 0.02 or complaint_rate > 0.001: roll back to 50% (floor 50) and reset clean streak
 * - Else: increment clean days, scale up according to tiered growth brackets up to target_cap
 */
export function calculateAdaptiveRamp(state: AdaptiveRampInput): AdaptiveRampResult {
  const {
    daily_cap,
    target_cap = WARMUP_TARGET_CAP,
    sent_yesterday,
    bounces_yesterday,
    complaints_yesterday,
    consecutive_clean_days,
    ramp_day,
  } = state

  const bounce_rate = bounces_yesterday / Math.max(sent_yesterday, 1)
  const complaint_rate = complaints_yesterday / Math.max(sent_yesterday, 1)

  let new_cap = daily_cap
  let new_consecutive_clean_days = consecutive_clean_days
  let is_rollback = false
  let rollback_reason: string | undefined
  let growth_factor = 1.0

  if (sent_yesterday === 0) {
    // No sends yesterday (first day, or skipped day) — hold cap, don't guess
    new_cap = daily_cap
    growth_factor = 1.0
  } else if (bounce_rate > 0.02 || complaint_rate > 0.001) {
    // Threshold breach: > 2% bounce or > 0.1% complaint
    new_cap = Math.max(Math.round(daily_cap * 0.5), WARMUP_FLOOR_CAP)
    new_consecutive_clean_days = 0
    is_rollback = true
    rollback_reason =
      bounce_rate > 0.02
        ? `Bounce rate breach: ${(bounce_rate * 100).toFixed(2)}% > 2.0%`
        : `Spam complaint breach: ${(complaint_rate * 100).toFixed(3)}% > 0.1%`
    growth_factor = 0.5
  } else {
    new_consecutive_clean_days += 1
    // Slow, steady growth: +20% per clean day (at least +5), capped at target.
    growth_factor = WARMUP_GROWTH
    new_cap = nextCleanDayCap(daily_cap, target_cap)
  }

  const new_ramp_day = ramp_day + 1

  return {
    new_cap,
    new_ramp_day,
    new_consecutive_clean_days,
    is_rollback,
    rollback_reason,
    bounce_rate,
    complaint_rate,
    growth_factor,
  }
}

// In-memory fallback / test state store
const fallbackStore = new Map<string, MailboxWarmupRecord>()
const fallbackAuditLogs: Array<{ actor: string; action: string; detail: Record<string, unknown> }> = []

export function _resetWarmupStateForTesting(initialRecords?: MailboxWarmupRecord[]) {
  fallbackStore.clear()
  fallbackAuditLogs.length = 0
  if (initialRecords) {
    for (const r of initialRecords) {
      const defaults: Partial<MailboxWarmupRecord> = {
        target_cap: WARMUP_TARGET_CAP,
        bounces_today: 0,
        complaints_today: 0,
        bounces_yesterday: 0,
        complaints_yesterday: 0,
        sent_yesterday: 0,
        consecutive_clean_days: 0,
      }
      fallbackStore.set(r.mailbox.toLowerCase().trim(), Object.assign({}, defaults, r) as MailboxWarmupRecord)
    }
  }
}

// Sending-domain rows for tests / dev without Supabase. Empty = no domain gate
// (only when Supabase isn't configured -- in production a missing row blocks).
const fallbackDomains = new Map<string, SendingDomainRecord>()

export function _setSendingDomainsForTesting(rows: SendingDomainRecord[] = []) {
  fallbackDomains.clear()
  for (const r of rows) fallbackDomains.set(r.domain.toLowerCase().trim(), { ...r })
}

/**
 * The domain's sending_domains row.
 *   record     the row
 *   null       not registered, or the lookup failed -> callers fail closed
 *   undefined  no domain registry at all (dev/tests without Supabase)
 */
export async function loadSendingDomain(domain: string): Promise<SendingDomainRecord | null | undefined> {
  const clean = (domain || '').toLowerCase().trim()
  if (supabase) {
    const { data, error } = await supabase.from('sending_domains').select('*').eq('domain', clean).limit(1)
    if (error) {
      console.error('[warmup-guard] sending_domains read failed, blocking sends:', error.message)
      return null
    }
    return (data?.[0] as SendingDomainRecord | undefined) ?? null
  }
  if (fallbackDomains.size === 0) return undefined
  return fallbackDomains.get(clean) ?? null
}

/** Every registered sending domain except retired ones. Throws when the registry can't be read. */
export async function listSendingDomains(): Promise<SendingDomainRecord[]> {
  if (supabase) {
    const { data, error } = await allRows(supabase.from('sending_domains').select('*').neq('state', 'burned'), 'domain')
    if (error) throw new Error(`sending_domains read failed: ${error.message}`)
    return (data || []) as SendingDomainRecord[]
  }
  return [...fallbackDomains.values()].filter((d) => d.state !== 'burned')
}

export function _getWarmupStateForTesting(mailbox: string): MailboxWarmupRecord | undefined {
  return fallbackStore.get(mailbox.toLowerCase().trim())
}

export function _getAuditLogsForTesting() {
  return [...fallbackAuditLogs]
}

function getTodayIso(overrideDate?: string): string {
  if (overrideDate) return overrideDate
  return new Date().toISOString().slice(0, 10)
}

/**
 * Reads mailbox_warmup row. If sent_today's date != today, roll sent_today into
 * sent_yesterday, reset sent_today to 0. Cap/ramp_day advancement itself happens
 * in the daily systemd job (B.1a), not here — this just reads current state.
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
        const row = data[0] as MailboxWarmupRecord
        let sentToday = row.sent_today ?? 0
        let bouncesToday = row.bounces_today ?? 0
        let complaintsToday = row.complaints_today ?? 0
        let sentYesterday = row.sent_yesterday ?? 0
        let bouncesYesterday = row.bounces_yesterday ?? 0
        let complaintsYesterday = row.complaints_yesterday ?? 0
        const lastSentDate = row.last_sent_date

        if (lastSentDate && lastSentDate !== todayIso) {
          // Day boundary detected in read path: roll today counters into yesterday
          sentYesterday = sentToday
          bouncesYesterday = bouncesToday
          complaintsYesterday = complaintsToday
          sentToday = 0
          bouncesToday = 0
          complaintsToday = 0

          await supabase
            .from('mailbox_warmup')
            .update({
              sent_yesterday: sentYesterday,
              bounces_yesterday: bouncesYesterday,
              complaints_yesterday: complaintsYesterday,
              sent_today: 0,
              bounces_today: 0,
              complaints_today: 0,
              last_sent_date: todayIso,
              updated_at: new Date().toISOString(),
            })
            .eq('mailbox', normalizedMailbox)
        }

        const dailyCap = row.daily_cap ?? WARMUP_START_CAP
        const rampDay = row.ramp_day ?? 1
        const targetCap = row.target_cap ?? WARMUP_TARGET_CAP
        const consecutiveCleanDays = row.consecutive_clean_days ?? 0
        const bounceRateYesterday = bouncesYesterday / Math.max(sentYesterday, 1)
        const complaintRateYesterday = complaintsYesterday / Math.max(sentYesterday, 1)

        return {
          cap: dailyCap,
          rampDay,
          sentToday,
          targetCap,
          bouncesYesterday,
          complaintsYesterday,
          sentYesterday,
          consecutiveCleanDays,
          bounceRateYesterday,
          complaintRateYesterday,
        }
      } else {
        // Mailbox row doesn't exist yet: insert Day 1 default
        const newRecord: MailboxWarmupRecord = {
          mailbox: normalizedMailbox,
          started_at: new Date().toISOString(),
          ramp_day: 1,
          daily_cap: WARMUP_START_CAP,
          target_cap: WARMUP_TARGET_CAP,
          sent_today: 0,
          bounces_today: 0,
          complaints_today: 0,
          bounces_yesterday: 0,
          complaints_yesterday: 0,
          sent_yesterday: 0,
          consecutive_clean_days: 0,
          last_sent_date: todayIso,
          updated_at: new Date().toISOString(),
        }

        await supabase.from('mailbox_warmup').insert([newRecord])
        return {
          cap: WARMUP_START_CAP,
          rampDay: 1,
          sentToday: 0,
          targetCap: WARMUP_TARGET_CAP,
          bouncesYesterday: 0,
          complaintsYesterday: 0,
          sentYesterday: 0,
          consecutiveCleanDays: 0,
          bounceRateYesterday: 0,
          complaintRateYesterday: 0,
        }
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
      daily_cap: WARMUP_START_CAP,
      target_cap: WARMUP_TARGET_CAP,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: todayIso,
      updated_at: new Date().toISOString(),
    }
    fallbackStore.set(normalizedMailbox, record)
  }

  if (record.last_sent_date && record.last_sent_date !== todayIso) {
    record.sent_yesterday = record.sent_today
    record.bounces_yesterday = record.bounces_today
    record.complaints_yesterday = record.complaints_today
    record.sent_today = 0
    record.bounces_today = 0
    record.complaints_today = 0
    record.last_sent_date = todayIso
    record.updated_at = new Date().toISOString()
  }

  const bounceRateYesterday = record.bounces_yesterday / Math.max(record.sent_yesterday, 1)
  const complaintRateYesterday = record.complaints_yesterday / Math.max(record.sent_yesterday, 1)

  return {
    cap: record.daily_cap,
    rampDay: record.ramp_day,
    sentToday: record.sent_today,
    targetCap: record.target_cap,
    bouncesYesterday: record.bounces_yesterday,
    complaintsYesterday: record.complaints_yesterday,
    sentYesterday: record.sent_yesterday,
    consecutiveCleanDays: record.consecutive_clean_days,
    bounceRateYesterday,
    complaintRateYesterday,
  }
}

export async function getDomainDailySent(domain: string, overrideDate?: string): Promise<number> {
  const normDomain = (domain || '').toLowerCase().trim()
  if (!normDomain) return 0
  const todayIso = getTodayIso(overrideDate)
  let total = 0

  if (supabase) {
    // Throws on a read error: a domain total that silently reads as 0 would
    // hand out the domain's whole cap again.
    const { data, error } = await allRows(supabase
      .from('mailbox_warmup')
      .select('mailbox, sent_today, last_sent_date')
      .ilike('mailbox', `%@${normDomain}`), 'mailbox')
    if (error) throw new Error(`mailbox_warmup read failed for ${normDomain}: ${error.message}`)
    for (const row of data || []) {
      if (!row.last_sent_date || row.last_sent_date === todayIso) {
        total += row.sent_today || 0
      }
    }
    return total
  }

  for (const [mb, rec] of fallbackStore.entries()) {
    if (mb.toLowerCase().endsWith(`@${normDomain}`)) {
      if (!rec.last_sent_date || rec.last_sent_date === todayIso) {
        total += rec.sent_today
      }
    }
  }

  return total
}

export interface CheckWarmupOptions {
  /** Extra domain ceiling on top of the sending_domains cap (the lower one wins). */
  domainMaxDaily?: number
  /**
   * 'campaign' (default) is cold mail: the domain must be approved and
   * ramping/active, and its daily cap applies. 'probe' (placement probes to
   * our own seeds) and 'test' (operator test sends) only use the mailbox cap,
   * so a domain can be measured while it ages or rests.
   */
  purpose?: 'campaign' | 'probe' | 'test'
}

/**
 * Checks whether requested email send count is permitted under today's mailbox warmup cap
 * and the domain's state and daily cap (sending_domains).
 * allowed = min(requestedCount, cap - sent_today, domainRemaining).
 */
export async function checkWarmupAllowed(
  mailbox: string,
  requestedCount: number,
  overrideDate?: string,
  options?: CheckWarmupOptions
): Promise<CheckWarmupAllowedResult> {
  const normalizedMailbox = (mailbox || 'dispatch@gateways.global').toLowerCase().trim()
  const safeRequested = Math.max(0, Math.floor(requestedCount || 0))
  const domain = normalizedMailbox.split('@')[1] || ''
  const purpose = options?.purpose ?? 'campaign'

  const { cap, rampDay, sentToday } = await getTodaysWarmupCap(normalizedMailbox, overrideDate)
  const remainingCap = Math.max(0, cap - sentToday)

  // 1. Domain gate: cold mail only leaves approved, ramping/active domains.
  let domainCeiling = options?.domainMaxDaily
  if (purpose === 'campaign') {
    const row = await loadSendingDomain(domain)
    if (row !== undefined) {
      const gate = row ? domainSendGate(row) : { ok: false as const, reason: `${domain} is not a registered sending domain.` }
      if (!gate.ok) {
        return { allowed: 0, blocked: safeRequested, remaining: 0, reason: gate.reason, cap, rampDay, sentToday, domainBlocked: true }
      }
      domainCeiling = Math.min(domainCeiling ?? Infinity, row!.daily_cap)
    }
  }

  // 2. Domain-level cap across all of the domain's mailboxes
  let effectiveCap = remainingCap
  let domainRemaining: number | undefined
  if (domainCeiling !== undefined) {
    let domainSent: number
    try {
      domainSent = await getDomainDailySent(domain, overrideDate)
    } catch (err) {
      const reason = `Couldn't read today's sends for ${domain}; holding sends. ${err instanceof Error ? err.message : String(err)}`
      return { allowed: 0, blocked: safeRequested, remaining: 0, reason, cap, rampDay, sentToday, domainRemaining: 0 }
    }
    domainRemaining = Math.max(0, domainCeiling - domainSent)
    effectiveCap = Math.min(effectiveCap, domainRemaining)
  }

  const allowed = Math.min(safeRequested, effectiveCap)
  const blocked = Math.max(0, safeRequested - allowed)

  let reason: string | undefined
  if (blocked > 0) {
    if (effectiveCap === 0 && domainCeiling !== undefined && remainingCap > 0) {
      reason = `Daily domain ceiling of ${domainCeiling} for ${domain} reached across all mailboxes.`
    } else if (remainingCap === 0) {
      reason = `Today's warmup cap of ${cap} for ${normalizedMailbox} (Day ${rampDay}) is completely exhausted (${sentToday} sent today).`
    } else {
      reason = `Only ${allowed} of ${safeRequested} can send today (Day ${rampDay} warmup cap ${cap}, ${sentToday} already sent) — remainder of ${blocked} queued for tomorrow.`
    }
  }

  return {
    allowed,
    blocked,
    remaining: effectiveCap,
    reason,
    cap,
    rampDay,
    sentToday,
    domainRemaining,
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

        // Also sync mailboxes table
        await supabase
          .from('mailboxes')
          .update({ sent_today: newSentToday })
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
      daily_cap: WARMUP_START_CAP,
      target_cap: WARMUP_TARGET_CAP,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: todayIso,
      updated_at: new Date().toISOString(),
    }
    fallbackStore.set(normalizedMailbox, record)
  }

  record.sent_today += count
  record.last_sent_date = todayIso
  record.updated_at = new Date().toISOString()
}

/**
 * Records a bounce or spam complaint for the given mailbox.
 * Increments today's running bounce/complaint counters so B.1a has real numbers to read tomorrow.
 */
export async function recordBounceOrComplaint(
  mailbox: string,
  kind: 'bounce' | 'complaint',
  overrideDate?: string
): Promise<void> {
  const normalizedMailbox = (mailbox || 'dispatch@gateways.global').toLowerCase().trim()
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
        const updatePayload =
          kind === 'bounce'
            ? { bounces_today: (row.bounces_today || 0) + 1 }
            : { complaints_today: (row.complaints_today || 0) + 1 }

        await supabase
          .from('mailbox_warmup')
          .update({
            ...updatePayload,
            last_sent_date: row.last_sent_date || todayIso,
            updated_at: new Date().toISOString(),
          })
          .eq('mailbox', normalizedMailbox)
        return
      }
    } catch (err) {
      console.error('[warmup-guard] Error recording bounce/complaint in Supabase:', err)
    }
  }

  // Fallback in-memory
  let record = fallbackStore.get(normalizedMailbox)
  if (!record) {
    record = {
      mailbox: normalizedMailbox,
      started_at: new Date().toISOString(),
      ramp_day: 1,
      daily_cap: WARMUP_START_CAP,
      target_cap: WARMUP_TARGET_CAP,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: todayIso,
      updated_at: new Date().toISOString(),
    }
    fallbackStore.set(normalizedMailbox, record)
  }

  if (kind === 'bounce') {
    record.bounces_today += 1
  } else {
    record.complaints_today += 1
  }
  record.updated_at = new Date().toISOString()
}

/**
 * The finished day's counters for the nightly advance.
 *
 * Normally the *_today counters hold the day that just ended -- all zero if
 * the mailbox didn't send. If the row was already rolled today (the read
 * path does that on the first send check of a new day), the finished day is
 * in *_yesterday and the *_today counters belong to today.
 *
 * This used to fall back to the previous *_yesterday values whenever a
 * mailbox sent nothing, so one clean day kept raising the cap every night
 * without further sending, and one bad day (e.g. a paused, resting mailbox)
 * cut the cap again every night.
 */
export function finishedDayCounts(
  row: Pick<
    MailboxWarmupRecord,
    'sent_today' | 'bounces_today' | 'complaints_today' | 'sent_yesterday' | 'bounces_yesterday' | 'complaints_yesterday' | 'last_sent_date'
  >,
  todayIso: string
): { sent: number; bounces: number; complaints: number; alreadyRolled: boolean } {
  if (row.last_sent_date === todayIso) {
    return {
      sent: row.sent_yesterday ?? 0,
      bounces: row.bounces_yesterday ?? 0,
      complaints: row.complaints_yesterday ?? 0,
      alreadyRolled: true,
    }
  }
  return {
    sent: row.sent_today ?? 0,
    bounces: row.bounces_today ?? 0,
    complaints: row.complaints_today ?? 0,
    alreadyRolled: false,
  }
}

/** Mailboxes the nightly job already evaluated on this UTC day (from its audit_log entries). */
async function mailboxesAdvancedOn(dayIso: string): Promise<Set<string>> {
  if (!supabase) return new Set()
  const next = new Date(`${dayIso}T00:00:00.000Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const { data, error } = await allRows(supabase
    .from('audit_log')
    .select('detail')
    .eq('actor', 'warmup_system')
    .in('action', ['warmup_advance', 'warmup_rollback', 'warmup_hold'])
    .gte('created_at', `${dayIso}T00:00:00.000Z`)
    .lt('created_at', next.toISOString()))
  if (error) throw new Error(`audit_log read failed: ${error.message}`)
  return new Set(
    (data || [])
      .map((r) => String((r.detail as Record<string, unknown> | null)?.mailbox || '').toLowerCase())
      .filter(Boolean)
  )
}

/**
 * Runs the B.1a adaptive ramp algorithm for all mailboxes (or a specific mailbox).
 * Called once per day right after rollover (by systemd timer conduit-warmup-advance.timer).
 * - Rolls today's metrics to yesterday if not rolled yet
 * - Evaluates bounce/complaint rate breaches
 * - Rolls back cap to 50% on breach and writes audit_log
 * - Advances cap according to growth brackets when clean and advances ramp_day
 */
export async function advanceDailyWarmup(
  specificMailbox?: string,
  overrideDate?: string
): Promise<AdvanceWarmupResult[]> {
  const todayIso = getTodayIso(overrideDate)
  const results: AdvanceWarmupResult[] = []

  if (supabase) {
    let query = supabase.from('mailbox_warmup').select('*')
    if (specificMailbox) {
      query = query.eq('mailbox', specificMailbox.toLowerCase().trim())
    }

    // Errors throw: this used to fall through to the in-memory test store and
    // report an advance that never reached the database.
    const { data, error } = await allRows(query, 'mailbox')
    if (error) throw new Error(`mailbox_warmup read failed: ${error.message}`)
    const advancedToday = await mailboxesAdvancedOn(todayIso)

    for (const rawRow of data || []) {
      const row = rawRow as MailboxWarmupRecord

      // Once per mailbox per UTC day. A second run (manual trigger, timer
      // retry) evaluated the same finished day again and grew the cap twice.
      if (advancedToday.has(row.mailbox.toLowerCase())) {
        results.push({
          mailbox: row.mailbox,
          old_cap: row.daily_cap,
          new_cap: row.daily_cap,
          ramp_day: row.ramp_day,
          is_rollback: false,
          action: 'already_advanced',
          detail: { mailbox: row.mailbox, date: todayIso },
        })
        continue
      }

      const finished = finishedDayCounts(row, todayIso)
      const sentYesterday = finished.sent
      const bouncesYesterday = finished.bounces
      const complaintsYesterday = finished.complaints

      const rampResult = calculateAdaptiveRamp({
        daily_cap: row.daily_cap ?? WARMUP_START_CAP,
        target_cap: row.target_cap ?? WARMUP_TARGET_CAP,
        sent_yesterday: sentYesterday,
        bounces_yesterday: bouncesYesterday,
        complaints_yesterday: complaintsYesterday,
        consecutive_clean_days: row.consecutive_clean_days ?? 0,
        ramp_day: row.ramp_day ?? 1,
      })

      const action = rampResult.is_rollback
        ? 'warmup_rollback'
        : sentYesterday === 0
        ? 'warmup_hold'
        : 'warmup_advance'

      // Update database row
      const { error: updateError } = await supabase
        .from('mailbox_warmup')
        .update({
          daily_cap: rampResult.new_cap,
          ramp_day: rampResult.new_ramp_day,
          consecutive_clean_days: rampResult.new_consecutive_clean_days,
          sent_yesterday: sentYesterday,
          bounces_yesterday: bouncesYesterday,
          complaints_yesterday: complaintsYesterday,
          // Already rolled today: the *_today counters are today's sends, keep them.
          ...(finished.alreadyRolled ? {} : { sent_today: 0, bounces_today: 0, complaints_today: 0 }),
          last_sent_date: todayIso,
          updated_at: new Date().toISOString(),
        })
        .eq('mailbox', row.mailbox)
      if (updateError) throw new Error(`mailbox_warmup update failed for ${row.mailbox}: ${updateError.message}`)

      // Audit entry; also the once-a-day marker read by mailboxesAdvancedOn.
      const auditDetail = {
        mailbox: row.mailbox,
        old_cap: row.daily_cap,
        new_cap: rampResult.new_cap,
        ramp_day: rampResult.new_ramp_day,
        sent_yesterday: sentYesterday,
        bounces_yesterday: bouncesYesterday,
        complaints_yesterday: complaintsYesterday,
        bounce_rate: rampResult.bounce_rate,
        complaint_rate: rampResult.complaint_rate,
        growth_factor: rampResult.growth_factor,
        reason: rampResult.rollback_reason,
      }

      const { error: auditError } = await supabase.from('audit_log').insert([
        {
          actor: 'warmup_system',
          action,
          detail: auditDetail,
          created_at: new Date().toISOString(),
        },
      ])
      if (auditError) console.error('[warmup-guard] audit_log insert failed:', auditError)

      results.push({
        mailbox: row.mailbox,
        old_cap: row.daily_cap,
        new_cap: rampResult.new_cap,
        ramp_day: rampResult.new_ramp_day,
        is_rollback: rampResult.is_rollback,
        action,
        reason: rampResult.rollback_reason,
        detail: auditDetail,
      })
    }

    return results
  }

  // Fallback in-memory logic
  const recordsToProcess = specificMailbox
    ? [fallbackStore.get(specificMailbox.toLowerCase().trim())].filter(Boolean) as MailboxWarmupRecord[]
    : Array.from(fallbackStore.values())

  for (const record of recordsToProcess) {
    const finished = finishedDayCounts(record, todayIso)
    const sentYesterday = finished.sent
    const bouncesYesterday = finished.bounces
    const complaintsYesterday = finished.complaints

    const rampResult = calculateAdaptiveRamp({
      daily_cap: record.daily_cap,
      target_cap: record.target_cap,
      sent_yesterday: sentYesterday,
      bounces_yesterday: bouncesYesterday,
      complaints_yesterday: complaintsYesterday,
      consecutive_clean_days: record.consecutive_clean_days,
      ramp_day: record.ramp_day,
    })

    const action = rampResult.is_rollback
      ? 'warmup_rollback'
      : sentYesterday === 0
      ? 'warmup_hold'
      : 'warmup_advance'

    const oldCap = record.daily_cap
    record.daily_cap = rampResult.new_cap
    record.ramp_day = rampResult.new_ramp_day
    record.consecutive_clean_days = rampResult.new_consecutive_clean_days
    record.sent_yesterday = sentYesterday
    record.bounces_yesterday = bouncesYesterday
    record.complaints_yesterday = complaintsYesterday
    if (!finished.alreadyRolled) {
      record.sent_today = 0
      record.bounces_today = 0
      record.complaints_today = 0
    }
    record.last_sent_date = todayIso
    record.updated_at = new Date().toISOString()

    const auditDetail = {
      mailbox: record.mailbox,
      old_cap: oldCap,
      new_cap: rampResult.new_cap,
      ramp_day: rampResult.new_ramp_day,
      sent_yesterday: sentYesterday,
      bounces_yesterday: bouncesYesterday,
      complaints_yesterday: complaintsYesterday,
      bounce_rate: rampResult.bounce_rate,
      complaint_rate: rampResult.complaint_rate,
      growth_factor: rampResult.growth_factor,
      reason: rampResult.rollback_reason,
    }

    fallbackAuditLogs.push({
      actor: 'warmup_system',
      action,
      detail: auditDetail,
    })

    results.push({
      mailbox: record.mailbox,
      old_cap: oldCap,
      new_cap: rampResult.new_cap,
      ramp_day: rampResult.new_ramp_day,
      is_rollback: rampResult.is_rollback,
      action,
      reason: rampResult.rollback_reason,
      detail: auditDetail,
    })
  }

  return results
}

/**
 * Steps back the daily warmup by one or more ramp days.
 * Used when manually rolling back ramp schedule to recover sender reputation.
 */
export async function stepBackDailyWarmup(
  specificMailbox?: string,
  targetDay?: number,
  overrideDate?: string
): Promise<StepBackWarmupResult[]> {
  const todayIso = getTodayIso(overrideDate)
  const results: StepBackWarmupResult[] = []

  if (supabase) {
    try {
      let query = supabase.from('mailbox_warmup').select('*')
      if (specificMailbox) {
        query = query.eq('mailbox', specificMailbox.toLowerCase().trim())
      }

      const { data, error } = await allRows(query, 'mailbox')
      if (!error && data && data.length > 0) {
        for (const rawRow of data) {
          const row = rawRow as MailboxWarmupRecord
          const oldRampDay = row.ramp_day ?? 1
          const oldCap = row.daily_cap ?? WARMUP_START_CAP

          const stepBackResult = calculateStepBackRamp({
            daily_cap: oldCap,
            ramp_day: oldRampDay,
            target_day: targetDay,
          })

          const cleanDaysReduction = Math.max(0, oldRampDay - stepBackResult.new_ramp_day)
          const newCleanDays = Math.max(0, (row.consecutive_clean_days ?? 1) - cleanDaysReduction)

          // Only the cap moves. Today's counters stay: zeroing sent_today let a
          // mailbox send a full cap again the same day and dropped today's
          // bounces from tonight's ramp decision. (It also used to overwrite
          // every campaign's ramp_day with this mailbox's.)
          const { error: updateError } = await supabase
            .from('mailbox_warmup')
            .update({
              daily_cap: stepBackResult.new_cap,
              ramp_day: stepBackResult.new_ramp_day,
              consecutive_clean_days: newCleanDays,
              updated_at: new Date().toISOString(),
            })
            .eq('mailbox', row.mailbox)
          if (updateError) throw new Error(`mailbox_warmup update failed for ${row.mailbox}: ${updateError.message}`)

          // Sync mailboxes table
          await supabase
            .from('mailboxes')
            .update({
              warmup_stage: `Day ${stepBackResult.new_ramp_day}`,
              daily_limit: stepBackResult.new_cap,
            })
            .eq('email', row.mailbox)

          const auditDetail = {
            mailbox: row.mailbox,
            old_cap: oldCap,
            new_cap: stepBackResult.new_cap,
            old_ramp_day: oldRampDay,
            new_ramp_day: stepBackResult.new_ramp_day,
            action: 'warmup_step_back',
          }

          await supabase.from('audit_log').insert([
            {
              actor: 'operator',
              action: 'warmup_step_back',
              detail: auditDetail,
              created_at: new Date().toISOString(),
            },
          ])

          results.push({
            mailbox: row.mailbox,
            old_cap: oldCap,
            new_cap: stepBackResult.new_cap,
            old_ramp_day: oldRampDay,
            new_ramp_day: stepBackResult.new_ramp_day,
            action: 'warmup_step_back',
            detail: auditDetail,
          })
        }

        return results
      }
    } catch (err) {
      console.error('[warmup-guard] Supabase error during stepBackDailyWarmup:', err)
    }
  }

  // Fallback in-memory logic
  const recordsToProcess = specificMailbox
    ? [fallbackStore.get(specificMailbox.toLowerCase().trim())].filter(Boolean) as MailboxWarmupRecord[]
    : Array.from(fallbackStore.values())

  for (const record of recordsToProcess) {
    const oldRampDay = record.ramp_day ?? 1
    const oldCap = record.daily_cap ?? WARMUP_START_CAP

    const stepBackResult = calculateStepBackRamp({
      daily_cap: oldCap,
      ramp_day: oldRampDay,
      target_day: targetDay,
    })

    const cleanDaysReduction = Math.max(0, oldRampDay - stepBackResult.new_ramp_day)
    record.daily_cap = stepBackResult.new_cap
    record.ramp_day = stepBackResult.new_ramp_day
    record.consecutive_clean_days = Math.max(0, (record.consecutive_clean_days ?? 1) - cleanDaysReduction)
    record.sent_today = 0
    record.bounces_today = 0
    record.complaints_today = 0
    record.last_sent_date = todayIso
    record.updated_at = new Date().toISOString()

    const auditDetail = {
      mailbox: record.mailbox,
      old_cap: oldCap,
      new_cap: stepBackResult.new_cap,
      old_ramp_day: oldRampDay,
      new_ramp_day: stepBackResult.new_ramp_day,
      action: 'warmup_step_back',
    }

    fallbackAuditLogs.push({
      actor: 'operator',
      action: 'warmup_step_back',
      detail: auditDetail,
    })

    results.push({
      mailbox: record.mailbox,
      old_cap: oldCap,
      new_cap: stepBackResult.new_cap,
      old_ramp_day: oldRampDay,
      new_ramp_day: stepBackResult.new_ramp_day,
      action: 'warmup_step_back',
      detail: auditDetail,
    })
  }

  return results
}
