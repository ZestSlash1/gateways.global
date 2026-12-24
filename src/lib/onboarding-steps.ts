/**
 * The onboarding checklist the n8n "Domain Onboarding - Runner" works
 * through for each newly bought domain, and how the Domains tab shows a
 * domain's progress. The step list must match ONBOARDING_STEPS in
 * n8n/domain-onboarding/lib.js (a test keeps them in sync).
 */
import type { SendingDomainState } from './domain-ramp'

export const ONBOARDING_STEPS = [
  'mailcow_domain',
  'blocklist_check',
  'auto_renew',
  'url_forward',
  'dns_publish',
  'mailboxes',
  'dns_verify',
  'link_host',
  'finish',
] as const

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

export const STEP_LABELS: Record<OnboardingStep, string> = {
  mailcow_domain: 'Added to the mail server with a DKIM key',
  blocklist_check: 'Checked against blocklists',
  auto_renew: 'Auto-renew turned on',
  url_forward: 'Website redirect set up',
  dns_publish: 'DNS records published',
  mailboxes: 'Sender mailboxes created',
  dns_verify: 'DNS verified from the internet',
  link_host: 'Own link address working over HTTPS',
  finish: 'Aging started',
}

/** Steps that can fail without holding up onboarding (recorded as skipped). */
export const OPTIONAL_STEPS: ReadonlySet<OnboardingStep> = new Set(['auto_renew'])

/** Same default as maxAttempts in the n8n Settings node: past this, a step waits for a person. */
export const STEP_MAX_ATTEMPTS = 48

export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped'

export interface OnboardingStepRow {
  step: string
  status: StepStatus
  attempts: number
  last_error: string | null
  updated_at: string | null
}

export interface DomainRegistryView {
  state: SendingDomainState
  dailyCap: number
  ceilingCap: number
  approvedAt: string | null
  approvedBy: string | null
  agingStartedAt: string | null
  agingDays: number
  steps: OnboardingStepRow[]
}

export type RegistryTone = 'good' | 'info' | 'warn' | 'bad' | 'muted'

export interface RegistrySummary {
  /** Short badge text. */
  label: string
  tone: RegistryTone
  /** One sentence: where the domain stands and what happens next. */
  detail: string
  canApprove: boolean
  doneSteps: number
  totalSteps: number
}

const DAY_MS = 86_400_000

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** The checklist in order, with a row for every step (missing rows read as pending). */
export function orderedSteps(steps: OnboardingStepRow[]): Array<OnboardingStepRow & { step: OnboardingStep; label: string; stuck: boolean }> {
  const byStep = new Map(steps.map((s) => [s.step, s]))
  return ONBOARDING_STEPS.map((step) => {
    const row = byStep.get(step) ?? { step, status: 'pending' as const, attempts: 0, last_error: null, updated_at: null }
    const stuck = row.status === 'failed' && row.attempts >= STEP_MAX_ATTEMPTS
    return { ...row, step, label: STEP_LABELS[step], stuck }
  })
}

export function summarizeRegistry(r: DomainRegistryView, now: Date = new Date()): RegistrySummary {
  const steps = orderedSteps(r.steps)
  const doneSteps = steps.filter((s) => s.status === 'done' || s.status === 'skipped').length
  const base = { doneSteps, totalSteps: steps.length, canApprove: false }

  switch (r.state) {
    case 'onboarding': {
      const stuck = steps.find((s) => s.stuck)
      if (stuck) {
        return { ...base, tone: 'bad', label: 'Setup stuck', detail: `${stuck.label} failed ${stuck.attempts} times: ${stuck.last_error || 'no reason recorded'}` }
      }
      const failing = steps.find((s) => s.status === 'failed')
      if (failing) {
        return { ...base, tone: 'warn', label: `Setting up · ${doneSteps}/${steps.length}`, detail: `Retrying "${failing.label}": ${failing.last_error || 'no reason recorded'}` }
      }
      const next = steps.find((s) => s.status !== 'done' && s.status !== 'skipped')
      return { ...base, tone: 'info', label: `Setting up · ${doneSteps}/${steps.length}`, detail: next ? `Next: ${next.label.toLowerCase()}.` : 'Finishing setup.' }
    }
    case 'aging': {
      const started = r.agingStartedAt ? Date.parse(r.agingStartedAt) : NaN
      const ends = Number.isFinite(started) ? new Date(started + r.agingDays * DAY_MS).toISOString() : null
      const daysLeft = ends ? Math.max(0, Math.ceil((Date.parse(ends) - now.getTime()) / DAY_MS)) : r.agingDays
      if (!r.approvedAt) {
        return {
          ...base,
          canApprove: true,
          tone: 'warn',
          label: 'Needs approval',
          detail: ends
            ? `Set up and aging until ${shortDate(ends)}. Approve it to start cold sending after that.`
            : 'Set up and aging. Approve it to start cold sending once aging ends.',
        }
      }
      if (daysLeft > 0 && ends) {
        return { ...base, tone: 'info', label: `Aging · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`, detail: `Approved. Cold sending starts after ${shortDate(ends)} at the starting limit.` }
      }
      return { ...base, tone: 'info', label: 'Starts tonight', detail: 'Approved and aged. The nightly run starts its cold sending.' }
    }
    case 'ramping':
      return { ...base, tone: 'good', label: `Ramping · ${r.dailyCap}/day`, detail: `Grows toward ${r.ceilingCap}/day after clean days with tests in the inbox.` }
    case 'active':
      return { ...base, tone: 'good', label: `Full volume · ${r.dailyCap}/day`, detail: `At its ${r.ceilingCap}/day ceiling.` }
    case 'resting':
      return { ...base, tone: 'muted', label: 'Resting', detail: 'No cold mail while its reputation recovers.' }
    case 'burned':
      return { ...base, tone: 'muted', label: 'Retired', detail: 'This domain never sends again.' }
  }
}
