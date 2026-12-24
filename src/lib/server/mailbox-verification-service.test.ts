import { test } from 'node:test'
import assert from 'node:assert/strict'

// Run with: npx tsx --conditions=react-server --test <file>
// (the react-server condition resolves 'server-only' to its empty module)

import { pollVerificationJob, startListVerification } from './mailbox-verification-service'
import type { MailboxCheck, MailboxVerdict } from '../mailbox-verdict'
import type { VerificationJob, VerificationStore } from './mailbox-verification-store'
import type { BulkTaskStatus, MailboxVerifierProvider } from './mailbox-verifier'

const NOW = Date.parse('2026-12-14T12:00:00Z')

const check = (email: string, verdict: MailboxVerdict, ageDays = 0): MailboxCheck => ({
  email,
  verdict,
  providerStatus: verdict,
  reason: verdict,
  provider: 'fake',
  isCatchAll: false,
  isDisposable: false,
  isRoleAccount: false,
  checkedAt: new Date(NOW - ageDays * 86_400_000).toISOString(),
})

function memoryStore(initial: MailboxCheck[] = []) {
  const rows = new Map(initial.map((c) => [c.email, c]))
  const jobs = new Map<string, VerificationJob>()
  let nextId = 1
  const store: VerificationStore = {
    async lookup(emails) {
      return new Map(emails.filter((e) => rows.has(e)).map((e) => [e, rows.get(e)!]))
    },
    async save(checks) {
      for (const c of checks) rows.set(c.email, c)
    },
    async findOpenJob(hash) {
      return [...jobs.values()].find((j) => j.emailHash === hash && j.status === 'running') ?? null
    },
    async createJob(job) {
      const created: VerificationJob = {
        ...job,
        id: `job-${nextId++}`,
        status: 'running',
        checked: 0,
        error: null,
        createdAt: new Date(NOW).toISOString(),
      }
      jobs.set(created.id, created)
      return created
    },
    async getJob(id) {
      return jobs.get(id) ?? null
    },
    async updateJob(id, patch) {
      const j = jobs.get(id)
      if (j) jobs.set(id, { ...j, ...patch })
    },
  }
  return { store, rows, jobs }
}

function fakeProvider() {
  const tasks = new Map<string, { emails: string[]; status: BulkTaskStatus }>()
  const created: string[][] = []
  const single: string[] = []
  const provider: MailboxVerifierProvider = {
    name: 'fake',
    async verifyOne(email) {
      single.push(email)
      return check(email, email.startsWith('bad') ? 'undeliverable' : 'deliverable')
    },
    async createBulkTask(emails) {
      created.push(emails)
      const taskId = `t${created.length}`
      tasks.set(taskId, {
        emails,
        status: { taskId, state: 'running', providerState: 'running', total: emails.length, checked: 0 },
      })
      return { taskId, submitted: emails.length }
    },
    async getBulkTask(taskId) {
      return tasks.get(taskId)!.status
    },
    getStatus: async () => ({ online: true, detail: 'fake' }),
  }
  return { provider, tasks, created, single }
}

const many = (n: number, prefix = 'lead') => Array.from({ length: n }, (_, i) => `${prefix}${i}@yahoo.com`)

test('fresh cached verdicts come back at once; the rest goes to one bulk task', async () => {
  const { store } = memoryStore([check('lead0@yahoo.com', 'deliverable', 2), check('lead1@yahoo.com', 'deliverable', 40)])
  const { provider, created } = fakeProvider()
  const res = await startListVerification(['LEAD0@yahoo.com', ...many(20)], 'test', { store, provider, now: NOW })
  assert.equal(res.configured, true)
  assert.deepEqual(res.verdicts.map((v) => v.email), ['lead0@yahoo.com'])
  assert.equal(res.pending, 19) // lead1 is stale, so it is re-checked
  assert.equal(created.length, 1)
  assert.equal(created[0].length, 19)
  assert.equal(res.jobs.length, 1)
})

test('starting the same list again reuses the running job instead of checking twice', async () => {
  const { store } = memoryStore()
  const { provider, created } = fakeProvider()
  const first = await startListVerification(many(30), undefined, { store, provider, now: NOW })
  const again = await startListVerification([...many(30)].reverse(), undefined, { store, provider, now: NOW })
  assert.equal(created.length, 1)
  assert.equal(again.jobs[0].id, first.jobs[0].id)
})

test('lists over 50k split into tasks of at most 50k', async () => {
  const { store } = memoryStore()
  const { provider, created } = fakeProvider()
  await startListVerification(many(60_000), undefined, { store, provider, now: NOW })
  assert.deepEqual(created.map((c) => c.length), [50_000, 10_000])
})

test('ten or fewer addresses are checked one by one and cached', async () => {
  const { store, rows } = memoryStore()
  const { provider, created, single } = fakeProvider()
  const res = await startListVerification(['good@gmail.com', 'bad@gmail.com'], undefined, { store, provider, now: NOW })
  assert.equal(created.length, 0)
  assert.equal(single.length, 2)
  assert.equal(res.pending, 0)
  assert.equal(rows.get('bad@gmail.com')?.verdict, 'undeliverable')
})

test('without a provider nothing is verified and the gap is reported', async () => {
  const { store } = memoryStore()
  const res = await startListVerification(many(15), undefined, { store, provider: null, now: NOW })
  assert.equal(res.configured, false)
  assert.equal(res.pending, 15)
  assert.equal(res.verdicts.length, 0)
})

test('lookupOnly never creates a task', async () => {
  const { store } = memoryStore()
  const { provider, created } = fakeProvider()
  const res = await startListVerification(many(15), undefined, { store, provider, now: NOW }, { lookupOnly: true })
  assert.equal(created.length, 0)
  assert.equal(res.pending, 15)
})

test('polling records progress, then caches every address when the task completes', async () => {
  const { store, rows } = memoryStore()
  const { provider, tasks } = fakeProvider()
  const emails = many(12)
  const { jobs } = await startListVerification(emails, undefined, { store, provider, now: NOW })
  const jobId = jobs[0].id
  const task = tasks.get('t1')!

  task.status = { ...task.status, checked: 5 }
  assert.equal((await pollVerificationJob(jobId, { store, provider }))?.checked, 5)

  // The provider answers for all but one address.
  task.status = {
    ...task.status,
    state: 'completed',
    providerState: 'completed',
    checked: 12,
    results: task.emails.slice(1).map((e) => check(e, 'deliverable')),
  }
  const done = await pollVerificationJob(jobId, { store, provider })
  assert.equal(done?.status, 'completed')
  assert.equal(rows.size, 12)
  const missing = rows.get([...task.emails].sort()[0])
  assert.equal(missing?.verdict, 'unknown')

  const after = await startListVerification(emails, undefined, { store, provider, now: NOW })
  assert.equal(after.pending, 0)
  assert.equal(after.verdicts.length, 12)
})

test('a task the provider fails is marked failed', async () => {
  const { store } = memoryStore()
  const { provider, tasks } = fakeProvider()
  const { jobs } = await startListVerification(many(12), undefined, { store, provider, now: NOW })
  const task = tasks.get('t1')!
  task.status = { ...task.status, state: 'failed', providerState: 'file_loading_error' }
  const res = await pollVerificationJob(jobs[0].id, { store, provider })
  assert.equal(res?.status, 'failed')
  assert.match(res?.error || '', /file_loading_error/)
})

test('replies and opt-outs are excluded, but an existing lead is still checked', async () => {
  const { store } = memoryStore([check('reply@example.test', 'deliverable'), check('a@example.test', 'unknown')])
  store.history = async () => new Map([['reply@example.test','reply'],['block@example.test','suppressed'],['lead@example.test','lead']])
  const { provider, single } = fakeProvider()
  const result = await startListVerification(['reply@example.test','block@example.test','lead@example.test','a@example.test'], undefined,
    { store, provider, now: NOW }, { retryUnknown: true })
  // reply@ and block@ are excluded; lead@ has no verdict yet so it is checked
  // like any other unknown address (a@ too), never silently dropped.
  assert.deepEqual(single.sort(), ['a@example.test', 'lead@example.test'])
  assert.deepEqual(result.excluded.map((e) => e.email).sort(), ['block@example.test', 'reply@example.test'])
  // Both checkable addresses (a@ unknown-retry, lead@) come back as verdicts.
  assert.equal(result.verdicts.length, 2)
})

test('an existing lead with a fresh verdict reuses it instead of re-checking', async () => {
  const { store } = memoryStore([check('known@example.test', 'deliverable', 2)])
  store.history = async () => new Map([['known@example.test', 'lead']])
  const { provider, single } = fakeProvider()
  const result = await startListVerification(['known@example.test'], undefined, { store, provider, now: NOW })
  assert.deepEqual(single, [])
  assert.equal(result.excluded.length, 0)
  assert.deepEqual(result.verdicts.map((v) => v.email), ['known@example.test'])
})

test('a paused job stays resumable and a cancellation preserves partial results', async () => {
  const { store, rows } = memoryStore()
  const { provider, tasks } = fakeProvider()
  const { jobs } = await startListVerification(many(12), undefined, { store, provider, now: NOW })
  const task = tasks.get('t1')!
  task.status.state = 'paused'
  assert.equal((await pollVerificationJob(jobs[0].id, { store, provider }))?.status, 'paused')
  task.status = { ...task.status, state: 'cancelled', checked: 1, results: [check(task.emails[0], 'risky')] }
  assert.equal((await pollVerificationJob(jobs[0].id, { store, provider }))?.status, 'cancelled')
  assert.equal(rows.size, 1)
})

test('switching to paid rechecks only unresolved free verdicts and honors lookup-only', async () => {
  const { store } = memoryStore([
    { ...check('a@yahoo.com', 'unknown'), provider: 'smtp-checker' },
    { ...check('b@yahoo.com', 'unknown'), provider: 'zerobounce' },
    check('c@yahoo.com', 'deliverable'),
  ])
  const fake = fakeProvider()
  const deps = { store, provider: { ...fake.provider, name: 'zerobounce' }, now: NOW }
  const list = ['a@yahoo.com', 'b@yahoo.com', 'c@yahoo.com']
  await startListVerification(list, undefined, deps, { lookupOnly: true })
  assert.equal(fake.created.length, 0)
  await startListVerification(list, undefined, deps)
  assert.deepEqual(fake.created, [['a@yahoo.com']])
})

test('partial results become reusable while the job is running without a duplicate submission', async () => {
  const { store, rows } = memoryStore()
  const { provider, created, tasks } = fakeProvider()
  const list = many(12)
  provider.snapshot = async () => [check(list[0], 'deliverable')]
  const deps = { provider, store, now: NOW }
  const first = await startListVerification(list, 'list', deps)
  const task = tasks.get('t1')!
  task.status.checked = 1
  task.status.telemetry = { deliverable: 1, risky: 0, undeliverable: 0, unknown: 0, uncheckable: 0, overQuota: 0 }
  await pollVerificationJob(first.jobs[0].id, deps)
  assert.equal(rows.size, 1)
  const second = await startListVerification(list, 'list', deps)
  assert.equal(second.verdicts.length, 1)
  assert.equal(created.length, 1)
})
