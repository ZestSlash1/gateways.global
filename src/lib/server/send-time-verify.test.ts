import { test } from 'node:test'
import assert from 'node:assert/strict'

// Run with: npx tsx --conditions=react-server --test <file>
// (the react-server condition resolves 'server-only' to its empty module)

import { sendTimeVerdict } from './send-time-verify'
import type { MailboxCheck, MailboxVerdict } from '../mailbox-verdict'
import type { VerificationStore } from './mailbox-verification-store'
import type { MailboxVerifierProvider } from './mailbox-verifier'

const NOW = Date.parse('2026-12-14T12:00:00Z')

function check(email: string, verdict: MailboxVerdict, ageDays = 0): MailboxCheck {
  return {
    email,
    verdict,
    providerStatus: verdict,
    reason: `reason for ${verdict}`,
    provider: 'fake',
    isCatchAll: false,
    isDisposable: false,
    isRoleAccount: false,
    checkedAt: new Date(NOW - ageDays * 86_400_000).toISOString(),
  }
}

function memoryStore(initial: MailboxCheck[] = [], opts: { failLookup?: boolean } = {}) {
  const rows = new Map(initial.map((c) => [c.email, c]))
  const saved: MailboxCheck[] = []
  const store: VerificationStore = {
    async lookup(emails) {
      if (opts.failLookup) throw new Error('db down')
      return new Map(emails.filter((e) => rows.has(e)).map((e) => [e, rows.get(e)!]))
    },
    async save(checks) {
      for (const c of checks) {
        rows.set(c.email, c)
        saved.push(c)
      }
    },
    findOpenJob: async () => null,
    createJob: async () => { throw new Error('unused') },
    getJob: async () => null,
    updateJob: async () => {},
  }
  return { store, saved }
}

function fakeProvider(byEmail: Record<string, MailboxVerdict>, opts: { fail?: boolean } = {}) {
  const calls: string[] = []
  const provider: MailboxVerifierProvider = {
    name: 'fake',
    async verifyOne(email) {
      calls.push(email)
      if (opts.fail) throw new Error('timeout')
      return check(email, byEmail[email] ?? 'unknown')
    },
    createBulkTask: async () => { throw new Error('unused') },
    getBulkTask: async () => { throw new Error('unused') },
    getStatus: async () => ({ online: true, detail: 'fake' }),
  }
  return { provider, calls }
}

test('a fresh cached deliverable verdict sends without calling the provider', async () => {
  const { store } = memoryStore([check('ok@yahoo.com', 'deliverable', 3)])
  const { provider, calls } = fakeProvider({})
  assert.equal(await sendTimeVerdict('OK@yahoo.com ', { store, provider, now: NOW }), null)
  assert.deepEqual(calls, [])
})

test('a cached undeliverable verdict skips and suppresses', async () => {
  const { store } = memoryStore([check('gone@att.net', 'undeliverable', 1)])
  const verdict = await sendTimeVerdict('gone@att.net', { store, provider: null, now: NOW })
  assert.equal(verdict?.suppress, true)
  assert.equal(verdict?.stopDrain, undefined)
})

test('risky and unknown are skipped but never suppressed', async () => {
  const { store } = memoryStore([check('maybe@cox.net', 'risky'), check('who@aol.com', 'unknown')])
  for (const email of ['maybe@cox.net', 'who@aol.com']) {
    const verdict = await sendTimeVerdict(email, { store, provider: null, now: NOW })
    assert.equal(verdict?.suppress, false)
    assert.equal(verdict?.stopDrain, undefined)
  }
})

test('a stale verdict is re-checked with the provider and the new answer cached', async () => {
  const { store, saved } = memoryStore([check('old@gmail.com', 'deliverable', 45)])
  const { provider, calls } = fakeProvider({ 'old@gmail.com': 'undeliverable' })
  const verdict = await sendTimeVerdict('old@gmail.com', { store, provider, now: NOW })
  assert.deepEqual(calls, ['old@gmail.com'])
  assert.equal(verdict?.suppress, true)
  assert.equal(saved.at(-1)?.verdict, 'undeliverable')
})

test('an unknown verdict older than a day is retried', async () => {
  const { store } = memoryStore([check('slow@aol.com', 'unknown', 2)])
  const { provider, calls } = fakeProvider({ 'slow@aol.com': 'deliverable' })
  assert.equal(await sendTimeVerdict('slow@aol.com', { store, provider, now: NOW }), null)
  assert.deepEqual(calls, ['slow@aol.com'])
})

test('an existing lead with no verdict is checked by the provider, not skipped', async () => {
  const { store, saved } = memoryStore()
  store.history = async () => new Map([['lead@gmail.com', 'lead']])
  const { provider, calls } = fakeProvider({ 'lead@gmail.com': 'deliverable' })
  // Deliverable -> null (send it), and the fresh verdict is cached for reuse.
  assert.equal(await sendTimeVerdict('lead@gmail.com', { store, provider, now: NOW }), null)
  assert.deepEqual(calls, ['lead@gmail.com'])
  assert.equal(saved.at(-1)?.verdict, 'deliverable')
})

test('a reply, suppression or bounce still excludes without a provider call', async () => {
  const { store } = memoryStore()
  for (const source of ['reply', 'suppressed', 'bounce']) {
    store.history = async () => new Map([['x@gmail.com', source]])
    const { provider, calls } = fakeProvider({})
    const verdict = await sendTimeVerdict('x@gmail.com', { store, provider, now: NOW })
    assert.equal(verdict?.suppress, false)
    assert.match(verdict?.reason || '', new RegExp(source))
    assert.deepEqual(calls, [])
  }
})

test('no verifier configured stops the drain instead of sending unverified', async () => {
  const { store } = memoryStore()
  const verdict = await sendTimeVerdict('new@comcast.net', { store, provider: null, now: NOW })
  assert.equal(verdict?.stopDrain, true)
  assert.equal(verdict?.suppress, false)
})

test('a verifier outage stops the drain and caches nothing', async () => {
  const { store, saved } = memoryStore()
  const { provider } = fakeProvider({}, { fail: true })
  const verdict = await sendTimeVerdict('new@comcast.net', { store, provider, now: NOW })
  assert.equal(verdict?.stopDrain, true)
  assert.equal(saved.length, 0)
})

test('a cache outage stops the drain', async () => {
  const { store } = memoryStore([], { failLookup: true })
  const { provider, calls } = fakeProvider({ 'x@gmail.com': 'deliverable' })
  const verdict = await sendTimeVerdict('x@gmail.com', { store, provider, now: NOW })
  assert.equal(verdict?.stopDrain, true)
  assert.deepEqual(calls, [])
})

test('uncheckable (Yahoo-hosted) addresses are skipped even with the former environment override', async () => {
  const yahoo = { ...check('jo@att.net', 'unknown'), providerStatus: 'yahoo_hosted' }
  const deferred = { ...check('busy@gmail.com', 'unknown'), providerStatus: 'smtp_421' }
  const { store } = memoryStore([yahoo, deferred])
  const strict = await sendTimeVerdict('jo@att.net', { store, provider: null, now: NOW })
  assert.equal(strict?.suppress, false)
  const old = process.env.MAILBOX_SEND_UNCHECKABLE
  try {
    process.env.MAILBOX_SEND_UNCHECKABLE = '1'
    assert.ok(await sendTimeVerdict('jo@att.net', { store, provider: null, now: NOW }))
  } finally {
    if (old === undefined) delete process.env.MAILBOX_SEND_UNCHECKABLE
    else process.env.MAILBOX_SEND_UNCHECKABLE = old
  }
  // A check that was tried and deferred is still skipped: it can be checked later.
  const busy = await sendTimeVerdict('busy@gmail.com', { store, provider: null, now: NOW })
  assert.equal(busy?.suppress, false)
})
