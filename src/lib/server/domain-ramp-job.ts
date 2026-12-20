import { allRows, inChunks } from '@/lib/postgrest'
import 'server-only'

import { supabase, insertAuditLog } from '@/lib/supabase'
import { finishedDayCounts, type MailboxWarmupRecord } from '@/lib/warmup-guard'
import {
  DOMAIN_RAMP,
  agingComplete,
  nextDomainCap,
  splitDomainCap,
  type DomainDay,
  type SendingDomainRecord,
  type SendingDomainState,
} from '@/lib/domain-ramp'

export interface DomainAdvanceResult {
  domain: string
  action: 'start' | 'wait' | 'grow' | 'hold' | 'step_back' | 'rest' | 'skipped' | 'error'
  fromState: SendingDomainState
  toState: SendingDomainState
  oldCap: number
  newCap: number
  perMailboxCap: number | null
  sendingMailboxes: number
  reason: string
  day?: DomainDay
}

type NextDomainState = Pick<SendingDomainRecord, 'state' | 'daily_cap' | 'consecutive_clean_days'>

function dayBefore(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** The finished day's sends/bounces/complaints summed over the domain's mailboxes, plus its resolved probes. */
async function domainDay(domain: string, todayIso: string): Promise<DomainDay> {
  const db = supabase!
  const suffix = `%@${domain}`
  const { data: rows, error } = await allRows(db.from('mailbox_warmup').select('*').ilike('mailbox', suffix), 'mailbox')
  if (error) throw new Error(`mailbox_warmup read failed for ${domain}: ${error.message}`)

  const day: DomainDay = { sent: 0, bounces: 0, complaints: 0, inboxProbes: 0, spamProbes: 0 }
  for (const row of (rows || []) as MailboxWarmupRecord[]) {
    const c = finishedDayCounts(row, todayIso)
    day.sent += c.sent
    day.bounces += c.bounces
    day.complaints += c.complaints
  }

  const { data: probes, error: probeError } = await allRows(db
    .from('inbox_placement_results')
    .select('landed_in')
    .ilike('sending_mailbox', suffix)
    .in('landed_in', ['inbox', 'spam'])
    .gte('checked_at', `${dayBefore(todayIso)}T00:00:00.000Z`)
    .lt('checked_at', `${todayIso}T00:00:00.000Z`))
  if (probeError) throw new Error(`inbox_placement_results read failed for ${domain}: ${probeError.message}`)
  for (const p of probes || []) {
    if (p.landed_in === 'inbox') day.inboxProbes += 1
    else day.spamProbes += 1
  }
  return day
}

/**
 * Gives each sending mailbox of the domain an even (rounded-down) share of
 * the domain cap. Sending = not paused in `mailboxes` AND has a warmup row
 * (a share for a mailbox without one would be wasted). Idempotent.
 */
async function splitCapsAcrossMailboxes(row: SendingDomainRecord): Promise<{ perMailboxCap: number; count: number }> {
  const db = supabase!
  const suffix = `%@${row.domain}`
  const [boxes, warm] = await Promise.all([
    allRows(db.from('mailboxes').select('email, status').ilike('email', suffix)),
    allRows(db.from('mailbox_warmup').select('mailbox').ilike('mailbox', suffix), 'mailbox'),
  ])
  if (boxes.error) throw new Error(`mailboxes read failed for ${row.domain}: ${boxes.error.message}`)
  if (warm.error) throw new Error(`mailbox_warmup read failed for ${row.domain}: ${warm.error.message}`)
  const warming = new Set((warm.data || []).map((w) => String(w.mailbox).toLowerCase()))
  const sending = (boxes.data || [])
    .filter((m) => m.status !== 'paused')
    .map((m) => String(m.email).toLowerCase())
    .filter((email) => warming.has(email))

  const perMailboxCap = splitDomainCap(row.daily_cap, sending.length)
  for (const batch of inChunks(sending)) {
    const { error } = await db
      .from('mailbox_warmup')
      .update({
        daily_cap: perMailboxCap,
        target_cap: splitDomainCap(row.ceiling_cap, sending.length),
        updated_at: new Date().toISOString(),
      })
      .in('mailbox', batch)
    if (error) throw new Error(`mailbox_warmup cap update failed for ${row.domain}: ${error.message}`)
  }
  return { perMailboxCap, count: sending.length }
}

/** Tomorrow's state for one domain, decided from the finished day. */
async function decide(
  row: SendingDomainRecord,
  todayIso: string,
  now: Date
): Promise<{ next: NextDomainState; action: DomainAdvanceResult['action']; reason: string; day?: DomainDay }> {
  const unchanged = { state: row.state, daily_cap: row.daily_cap, consecutive_clean_days: row.consecutive_clean_days }
  if (row.state === 'aging') {
    if (!agingComplete(row, now)) {
      return { next: unchanged, action: 'wait', reason: `Aging (${row.aging_days} days from ${row.aging_started_at ?? 'not started'}).` }
    }
    if (!row.approved_at) return { next: unchanged, action: 'wait', reason: 'Aged; waiting for approval on the Domains tab.' }
    return {
      next: { state: 'ramping', daily_cap: DOMAIN_RAMP.startCap, consecutive_clean_days: 0 },
      action: 'start',
      reason: `Aged and approved; cold sending starts at ${DOMAIN_RAMP.startCap}/day.`,
    }
  }

  const day = await domainDay(row.domain, todayIso)
  const step = nextDomainCap(
    { dailyCap: row.daily_cap, ceilingCap: row.ceiling_cap, consecutiveCleanDays: row.consecutive_clean_days },
    day
  )
  const capped = Math.min(Math.max(0, step.dailyCap), row.ceiling_cap)
  return {
    next: {
      state: step.action === 'rest' ? 'resting' : capped >= row.ceiling_cap ? 'active' : 'ramping',
      daily_cap: step.action === 'rest' ? 0 : capped,
      consecutive_clean_days: step.consecutiveCleanDays,
    },
    action: step.action,
    reason: step.reason,
    day,
  }
}

/**
 * Nightly per-domain ramp (runs after advanceDailyWarmup, from
 * /api/cron/warmup-advance). Once per domain per UTC day:
 *   aging    -> ramping at DOMAIN_RAMP.startCap once aged AND approved
 *   ramping  -> nextDomainCap() on the finished day; 'active' at the ceiling,
 *   active      'resting' on a rest verdict
 * then splits the domain cap across its sending mailboxes, overriding the
 * per-mailbox ramp so mailbox count can no longer multiply volume.
 *
 * Safe to re-run: a domain is claimed with a compare-and-set on
 * last_advanced_on, so overlapping runs can't advance it twice; the split
 * runs on every pass (it's idempotent), so a run that failed after the
 * claim is repaired by the next one. One domain's failure doesn't stop the rest.
 */
export async function advanceSendingDomains(overrideDate?: string, now: Date = new Date()): Promise<DomainAdvanceResult[]> {
  if (!supabase) throw new Error('Supabase is not configured')
  const db = supabase
  const todayIso = overrideDate || now.toISOString().slice(0, 10)

  const { data, error } = await allRows(db.from('sending_domains').select('*').in('state', ['aging', 'ramping', 'active']), 'domain')
  if (error) throw new Error(`sending_domains read failed: ${error.message}`)

  const results: DomainAdvanceResult[] = []
  for (const row of (data || []) as SendingDomainRecord[]) {
    const base = { domain: row.domain, fromState: row.state, oldCap: row.daily_cap }
    try {
      let current: SendingDomainRecord = row
      let action: DomainAdvanceResult['action'] = 'skipped'
      let reason = 'Already advanced today.'
      let day: DomainDay | undefined

      if (row.last_advanced_on !== todayIso) {
        const decision = await decide(row, todayIso, now)
        // Compare-and-set: only the run that flips last_advanced_on applies the step.
        const { data: claimed, error: claimError } = await db
          .from('sending_domains')
          .update({ ...decision.next, last_advanced_on: todayIso, updated_at: new Date().toISOString() })
          .eq('domain', row.domain)
          .or(`last_advanced_on.is.null,last_advanced_on.neq.${todayIso}`)
          .select('*')
        if (claimError) throw new Error(`sending_domains update failed: ${claimError.message}`)
        if (claimed && claimed.length > 0) {
          current = claimed[0] as SendingDomainRecord
          action = decision.action
          reason = decision.reason
          day = decision.day
        } else {
          reason = 'Advanced by a concurrent run.'
        }
      }

      const split =
        current.state === 'ramping' || current.state === 'active'
          ? await splitCapsAcrossMailboxes(current)
          : { perMailboxCap: null, count: 0 }

      const result: DomainAdvanceResult = {
        ...base,
        action,
        toState: current.state,
        newCap: current.daily_cap,
        perMailboxCap: split.perMailboxCap,
        sendingMailboxes: split.count,
        reason,
        day,
      }
      results.push(result)
      if (action !== 'wait' && action !== 'skipped') {
        // insertAuditLog reports failure in its result rather than throwing.
        const { error: auditError } = await insertAuditLog({ actor: 'warmup_system', action: `domain_ramp_${action}`, detail: { ...result } })
        if (auditError) console.error(`[domain-ramp] audit log failed for ${row.domain}:`, auditError)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[domain-ramp] ${row.domain}:`, message)
      results.push({ ...base, action: 'error', toState: row.state, newCap: row.daily_cap, perMailboxCap: null, sendingMailboxes: 0, reason: message })
    }
  }
  return results
}
