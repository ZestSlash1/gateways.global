import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ONBOARDING_STEPS, STEP_MAX_ATTEMPTS, orderedSteps, summarizeRegistry, type DomainRegistryView } from './onboarding-steps'

test('the dashboard and the n8n workflow walk the same checklist', () => {
  const lib = readFileSync(path.join(process.cwd(), 'n8n/domain-onboarding/lib.js'), 'utf8')
  const block = lib.match(/const ONBOARDING_STEPS = \[([\s\S]*?)\n\]/)
  assert.ok(block, 'ONBOARDING_STEPS not found in lib.js')
  const n8nSteps = [...block![1].matchAll(/^\s*'([a-z_]+)'/gm)].map((m) => m[1])
  assert.deepEqual(n8nSteps, [...ONBOARDING_STEPS])
})

const now = new Date('2026-10-10T12:00:00Z')
const view = (over: Partial<DomainRegistryView>): DomainRegistryView => ({
  state: 'onboarding',
  dailyCap: 0,
  ceilingCap: 300,
  approvedAt: null,
  approvedBy: null,
  agingStartedAt: null,
  agingDays: 7,
  steps: [],
  ...over,
})
const done = (step: string) => ({ step, status: 'done' as const, attempts: 1, last_error: null, updated_at: '2026-10-10T10:00:00Z' })

test('orderedSteps: every step listed in order, missing rows pending', () => {
  const steps = orderedSteps([done('dns_publish')])
  assert.equal(steps.length, ONBOARDING_STEPS.length)
  assert.equal(steps[0].step, 'mailcow_domain')
  assert.equal(steps[0].status, 'pending')
  assert.equal(steps.find((s) => s.step === 'dns_publish')!.status, 'done')
})

test('onboarding: progress, retrying, stuck', () => {
  assert.equal(summarizeRegistry(view({ steps: [done('mailcow_domain'), done('blocklist_check')] }), now).label, `Setting up · 2/${ONBOARDING_STEPS.length}`)
  const retrying = summarizeRegistry(view({ steps: [{ step: 'mailcow_domain', status: 'failed', attempts: 3, last_error: 'HTTP 502', updated_at: null }] }), now)
  assert.equal(retrying.tone, 'warn')
  assert.match(retrying.detail, /HTTP 502/)
  const stuck = summarizeRegistry(view({ steps: [{ step: 'dns_verify', status: 'failed', attempts: STEP_MAX_ATTEMPTS, last_error: 'DKIM: no key', updated_at: null }] }), now)
  assert.equal(stuck.label, 'Setup stuck')
  assert.equal(stuck.tone, 'bad')
  assert.match(stuck.detail, /DKIM: no key/)
})

test('aging: needs approval, approved and counting down, approved and due', () => {
  const unapproved = summarizeRegistry(view({ state: 'aging', agingStartedAt: '2026-10-08T00:00:00Z' }), now)
  assert.equal(unapproved.canApprove, true)
  assert.equal(unapproved.label, 'Needs approval')
  assert.match(unapproved.detail, /15 Oct/)

  const counting = summarizeRegistry(view({ state: 'aging', agingStartedAt: '2026-10-08T00:00:00Z', approvedAt: '2026-10-09T00:00:00Z' }), now)
  assert.equal(counting.canApprove, false)
  assert.equal(counting.label, 'Aging · 5 days left')

  const due = summarizeRegistry(view({ state: 'aging', agingStartedAt: '2026-10-01T00:00:00Z', approvedAt: '2026-10-02T00:00:00Z' }), now)
  assert.equal(due.label, 'Starts tonight')
})

test('ramping, active, resting read as states, not progress', () => {
  assert.equal(summarizeRegistry(view({ state: 'ramping', dailyCap: 72, ceilingCap: 144 }), now).label, 'Ramping · 72/day')
  assert.equal(summarizeRegistry(view({ state: 'active', dailyCap: 300 }), now).tone, 'good')
  assert.equal(summarizeRegistry(view({ state: 'resting' }), now).label, 'Resting')
})
