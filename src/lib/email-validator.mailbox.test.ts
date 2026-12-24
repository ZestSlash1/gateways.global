import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runBulkEmailValidation } from './email-validator'
import type { MailboxCheck, MailboxVerdict } from './mailbox-verdict'

const check = (email: string, verdict: MailboxVerdict, isDisposable = false): MailboxCheck => ({
  email,
  verdict,
  providerStatus: verdict,
  reason: `provider says ${verdict}`,
  provider: 'fake',
  isCatchAll: false,
  isDisposable,
  isRoleAccount: false,
  checkedAt: '2026-12-14T00:00:00Z',
})

/**
 * Fakes the dashboard API: every domain has MX, nothing is suppressed, and
 * the verifier runs one bulk job that completes on the second poll.
 */
function fakeApi(opts: { configured: boolean; verdicts: Record<string, MailboxVerdict> }) {
  const posts: Array<{ emails: string[]; lookupOnly?: boolean }> = []
  let polls = 0
  const fn = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 })
    if (u.startsWith('/api/leads/preflight')) {
      return json({ results: body.domains.map((d: string) => ({ domain: d, mailServerStatus: 'ok', isTypoDomain: false })) })
    }
    if (u.startsWith('/api/campaigns/suppression-check')) return json({ suppressed: [] })
    if (u === '/api/leads/verify' && init?.method === 'POST') {
      posts.push(body)
      if (!opts.configured) return json({ configured: false, provider: null, verdicts: [], jobs: [], pending: body.emails.length })
      if (!body.lookupOnly) {
        return json({ configured: true, provider: 'fake', verdicts: [], jobs: [{ id: 'j1', status: 'running', total: body.emails.length, checked: 0, error: null }], pending: body.emails.length })
      }
      const verdicts = body.emails
        .filter((e: string) => opts.verdicts[e])
        .map((e: string) => check(e, opts.verdicts[e], e.includes('burner')))
      return json({ configured: true, provider: 'fake', verdicts, jobs: [], pending: body.emails.length - verdicts.length })
    }
    if (u.startsWith('/api/leads/verify?job=')) {
      polls++
      const status = polls >= 2 ? 'completed' : 'running'
      return json({ job: { id: 'j1', status, total: 5, checked: polls >= 2 ? 5 : 2, error: null } })
    }
    throw new Error(`unexpected request ${u}`)
  }) as typeof fetch
  return { fn, posts, polls: () => polls }
}

const rows = [
  { email: 'alive@yahoo.com' },
  { email: 'dead@att.net' },
  { email: 'maybe@cox.net' },
  { email: 'noanswer@aol.com' },
  { email: 'burner@verizon.net' },
  { email: 'not-an-email' },
]

test('only mailbox-confirmed addresses are deliverable', async () => {
  const api = fakeApi({
    configured: true,
    verdicts: {
      'alive@yahoo.com': 'deliverable',
      'dead@att.net': 'undeliverable',
      'maybe@cox.net': 'risky',
      'noanswer@aol.com': 'unknown',
      'burner@verizon.net': 'undeliverable',
    },
  })
  const summary = await runBulkEmailValidation(rows, { fetchFn: api.fn, pollIntervalMs: 1 })
  const byEmail = Object.fromEntries(summary.records.map((r) => [r.email, r.status]))
  assert.deepEqual(byEmail, {
    'alive@yahoo.com': 'deliverable',
    'dead@att.net': 'undeliverable',
    'maybe@cox.net': 'risky',
    'noanswer@aol.com': 'unverified',
    'burner@verizon.net': 'disposable',
    'not-an-email': 'invalid-syntax',
  })
  assert.equal(summary.counts.deliverable, 1)
  assert.equal(summary.counts.undeliverable, 1)
  assert.equal(summary.counts.unverified, 1)
  assert.equal(summary.mailboxVerification.checked, 5)
  assert.equal(api.polls(), 2)
  // First call may start a job; the collecting call must not.
  assert.deepEqual(api.posts.map((p) => p.lookupOnly), [false, true])
})

test('without a verifier nothing is reported as deliverable', async () => {
  const api = fakeApi({ configured: false, verdicts: {} })
  const summary = await runBulkEmailValidation(rows, { fetchFn: api.fn, pollIntervalMs: 1 })
  assert.equal(summary.counts.deliverable, 0)
  assert.equal(summary.counts.unverified, 5)
  assert.equal(summary.mailboxVerification.configured, false)
  assert.ok(summary.warnings.some((w) => /No mailbox verifier/.test(w)))
})

test('all-domain review uses only cached verdicts and never starts a job', async () => {
  const api = fakeApi({ configured: true, verdicts: { 'alive@yahoo.com': 'deliverable' } })
  const result = await runBulkEmailValidation(rows, { provider: 'hygiene', fetchFn: api.fn, pollIntervalMs: 1 })
  assert.equal(api.posts.length, 1)
  assert.equal(api.posts[0].lookupOnly, true)
  assert.equal(result.counts.deliverable, 1)
  assert.equal(result.counts.unverified, 4)
  assert.equal(api.polls(), 0)
})

test('missing suppression results leave the affected batch unverified', async () => {
  const api = fakeApi({ configured: true, verdicts: {} })
  const result = await runBulkEmailValidation(rows, {
    fetchFn: (url, init) => String(url).includes('suppression-check')
      ? Promise.resolve(Response.json({})) : api.fn(url, init),
  })
  assert.equal(api.posts.length, 0)
  assert.equal(result.counts.unverified, 5)
})

test('domain routing is distinguished from mailbox evidence without launching probes', async () => {
  const api = fakeApi({ configured: true, verdicts: {} })
  const result = await runBulkEmailValidation([{ email: 'user@icloud.com' }], {
    provider: 'hygiene', fetchFn: (url, init) => String(url).includes('preflight')
      ? Promise.resolve(Response.json({ results: [{ domain: 'icloud.com', route: 'mx', mailHost: 'Apple iCloud', mailServerStatus: 'ok' }] }))
      : api.fn(url, init),
  })
  assert.equal(result.records[0].mailHost, 'Apple iCloud')
  assert.equal(result.records[0].status, 'unverified')
  assert.equal(api.posts[0].lookupOnly, true)
})
