/**
 * Per-DOMAIN cold-send ramp. Gmail and Yahoo judge reputation by domain (and
 * IP), not by mailbox, so the cap that grows is the domain's; each mailbox
 * gets an even share of it. The old per-mailbox caps multiplied with mailbox
 * count: getgatewaysglobal.net reached 15 mailboxes x ~18 = 269/day while the
 * intended domain ceiling was 144.
 *
 * Schedule ("moderate", chosen 2026-10-03): 7 days of aging with no cold mail,
 * then 20/day, +20% per clean day, ceiling 300/day per domain.
 */
export const DOMAIN_RAMP = {
  agingDays: 7,
  startCap: 20,
  growth: 1.2,
  minStep: 5,
  ceilingCap: 300,
  /** Bounce + block rate that halves the cap (chosen 2026-10-03). */
  stepBackBounceRate: 0.03,
  /** Bounce + block rate that rests the domain (chosen 2026-10-03). */
  restBounceRate: 0.08,
  /** Below this many sends a day's bounce rate is noise (1 bounce in 5 is 20%). */
  minSampleSize: 10,
  /** A day only counts as clean if it used at least this share of its cap. */
  minUsedShare: 0.5,
  /** Clean days in a row, each with placement tests in the inbox, before the cap grows. */
  inboxDaysToGrow: 2,
} as const

/** States whose domains get a daily placement test of their own (aging ones included: measure before cold mail). */
export const PROBED_STATES: ReadonlyArray<SendingDomainState> = ['aging', 'ramping', 'active']

/** Domains due a placement test today: probed states, not yet tested today. */
export function domainsToProbe(rows: Array<Pick<SendingDomainRecord, 'domain' | 'state'>>, probedToday: ReadonlySet<string>): string[] {
  return rows
    .filter((r) => PROBED_STATES.includes(r.state) && !probedToday.has(r.domain.toLowerCase()))
    .map((r) => r.domain.toLowerCase())
}

export type SendingDomainState = 'onboarding' | 'aging' | 'ramping' | 'active' | 'resting' | 'burned'

export interface SendingDomainRecord {
  domain: string
  state: SendingDomainState
  daily_cap: number
  ceiling_cap: number
  consecutive_clean_days: number
  aging_days: number
  aging_started_at: string | null
  approved_at: string | null
  approved_by?: string | null
  last_advanced_on: string | null
  notes?: string | null
}

/** What one finished UTC day looked like for a domain, summed over its mailboxes. */
export interface DomainDay {
  sent: number
  /** Hard bounces + 5.7.x blocks (the bounce scanner counts both as bounces). */
  bounces: number
  complaints: number
  /** Placement probes from this domain resolved that day. */
  inboxProbes: number
  spamProbes: number
}

export interface DomainRampInput {
  dailyCap: number
  ceilingCap: number
  consecutiveCleanDays: number
}

export type DomainRampAction = 'grow' | 'hold' | 'step_back' | 'rest'

export interface DomainRampStep {
  action: DomainRampAction
  dailyCap: number
  consecutiveCleanDays: number
  reason: string
}

/** The cap after one more clean day: +20% (at least +5), never past the ceiling. */
export function grownCap(cap: number, ceilingCap: number): number {
  const base = Math.max(cap, DOMAIN_RAMP.startCap)
  return Math.min(Math.max(Math.round(base * DOMAIN_RAMP.growth), base + DOMAIN_RAMP.minStep), ceilingCap)
}

/** Half the cap, but not below the start cap -- a bad day slows the ramp, it doesn't restart it. */
export function steppedBackCap(cap: number): number {
  return Math.max(DOMAIN_RAMP.startCap, Math.floor(cap / 2))
}

/**
 * Decides tomorrow's domain cap from the day that just finished.
 *
 * Returns one of:
 *   grow       clean day with real volume -> grownCap(), clean-day streak +1
 *   hold       not enough signal (or a warning sign) -> same cap, streak unchanged or reset
 *   step_back  a bad day -> steppedBackCap(), streak reset to 0
 *   rest       reputation emergency -> cap 0; the job moves the domain to 'resting'
 */
export function nextDomainCap(state: DomainRampInput, day: DomainDay): DomainRampStep {
  const cap = state.dailyCap
  const streak = state.consecutiveCleanDays
  const bounceRate = day.sent > 0 ? day.bounces / day.sent : 0
  const pct = (r: number) => `${(r * 100).toFixed(1)}%`

  // Worst first: the first rule that matches decides.
  if (day.sent >= DOMAIN_RAMP.minSampleSize && bounceRate >= DOMAIN_RAMP.restBounceRate) {
    return { action: 'rest', dailyCap: 0, consecutiveCleanDays: 0, reason: `Bounce/block rate ${pct(bounceRate)} (${day.bounces}/${day.sent}) is at or above ${pct(DOMAIN_RAMP.restBounceRate)}; resting the domain.` }
  }
  if (day.sent >= DOMAIN_RAMP.minSampleSize && bounceRate >= DOMAIN_RAMP.stepBackBounceRate) {
    return { action: 'step_back', dailyCap: steppedBackCap(cap), consecutiveCleanDays: 0, reason: `Bounce/block rate ${pct(bounceRate)} (${day.bounces}/${day.sent}) is at or above ${pct(DOMAIN_RAMP.stepBackBounceRate)}.` }
  }
  if (day.complaints >= 2) {
    return { action: 'step_back', dailyCap: steppedBackCap(cap), consecutiveCleanDays: 0, reason: `${day.complaints} spam complaints in one day.` }
  }
  if (day.spamProbes > 0 && day.spamProbes >= day.inboxProbes) {
    return { action: 'step_back', dailyCap: steppedBackCap(cap), consecutiveCleanDays: 0, reason: `${day.spamProbes} of ${day.spamProbes + day.inboxProbes} placement probes landed in spam.` }
  }
  if (day.complaints === 1) {
    return { action: 'hold', dailyCap: cap, consecutiveCleanDays: 0, reason: 'One spam complaint; holding the cap.' }
  }
  if (day.spamProbes > 0) {
    return { action: 'hold', dailyCap: cap, consecutiveCleanDays: 0, reason: `${day.spamProbes} of ${day.spamProbes + day.inboxProbes} placement probes landed in spam; holding the cap.` }
  }
  // Growth has to be earned at volume: a quiet or half-used day proves nothing.
  if (day.sent < Math.ceil(cap * DOMAIN_RAMP.minUsedShare)) {
    return { action: 'hold', dailyCap: cap, consecutiveCleanDays: streak, reason: `Sent ${day.sent} of a ${cap} cap; too little volume to earn growth.` }
  }
  // ...and in the inbox: no bounces proves the mail was accepted, not that it
  // was read. Sending more while it lands in spam only teaches Gmail faster.
  if (day.inboxProbes === 0) {
    return { action: 'hold', dailyCap: cap, consecutiveCleanDays: streak, reason: 'No placement test reached the inbox; holding until one does.' }
  }
  const nextStreak = streak + 1
  if (nextStreak < DOMAIN_RAMP.inboxDaysToGrow) {
    return { action: 'hold', dailyCap: cap, consecutiveCleanDays: nextStreak, reason: `Clean day with tests in the inbox (${nextStreak} of ${DOMAIN_RAMP.inboxDaysToGrow} in a row needed to grow).` }
  }
  const grown = grownCap(cap, state.ceilingCap)
  return {
    action: 'grow',
    dailyCap: grown,
    consecutiveCleanDays: nextStreak,
    reason: grown > cap ? `Clean day (${day.sent} sent, ${pct(bounceRate)} bounces, ${day.inboxProbes} tests in the inbox); cap ${cap} -> ${grown}.` : `Clean day at the ${state.ceilingCap} ceiling.`,
  }
}

/**
 * Even share of the domain cap per sending mailbox, rounded DOWN: the shares
 * can never sum past the domain cap, so mailboxes draining in parallel (each
 * counting only its own sends) can't overshoot the domain together.
 */
export function splitDomainCap(domainCap: number, mailboxCount: number): number {
  if (mailboxCount <= 0 || domainCap <= 0) return 0
  return Math.floor(domainCap / mailboxCount)
}

/** True once the domain has sat out its aging period. */
export function agingComplete(row: Pick<SendingDomainRecord, 'aging_started_at' | 'aging_days'>, now: Date): boolean {
  if (!row.aging_started_at) return false
  const started = new Date(row.aging_started_at).getTime()
  if (!Number.isFinite(started)) return false
  return now.getTime() - started >= row.aging_days * 86_400_000
}

/** Whether cold campaign mail may leave this domain right now, and why not. */
export function domainSendGate(row: SendingDomainRecord): { ok: true } | { ok: false; reason: string } {
  switch (row.state) {
    case 'ramping':
    case 'active':
      if (!row.approved_at) return { ok: false, reason: `${row.domain} has not been approved for sending.` }
      if (row.daily_cap <= 0) return { ok: false, reason: `${row.domain} has a daily cap of 0.` }
      return { ok: true }
    case 'onboarding':
      return { ok: false, reason: `${row.domain} is still being set up (onboarding checklist not finished).` }
    case 'aging':
      return {
        ok: false,
        reason: row.approved_at
          ? `${row.domain} is aging; cold sending starts after ${row.aging_days} days.`
          : `${row.domain} is aging and still needs approval on the Domains tab.`,
      }
    case 'resting':
      return { ok: false, reason: `${row.domain} is resting to recover its reputation.` }
    case 'burned':
      return { ok: false, reason: `${row.domain} is retired and never sends.` }
  }
}
