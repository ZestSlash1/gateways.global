import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Run with: npx tsx --conditions=react-server --test <file>
// (the react-server condition resolves 'server-only' to its empty module)

import { createSmtpCheckerProvider, toMailboxCheck, VerifierError } from './mailbox-verifier'

interface Call {
  url: string
  init?: RequestInit
}

function fakeFetch(reply: (call: Call) => { status?: number; body: unknown } | Error) {
  const calls: Call[] = []
  const fn = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(url), init }
    calls.push(call)
    const r = reply(call)
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 })
  }) as typeof fetch
  return { fn, calls }
}

const BASE = 'http://100.97.72.115:8790/'

test('verifyOne posts to /verify with the bearer token', async () => {
  const { fn, calls } = fakeFetch(() => ({
    body: { email: 'jane@gmail.com', verdict: 'deliverable', providerStatus: 'smtp_250_2.1.5', reason: 'ok', checkedAt: '2026-12-14T00:00:00Z' },
  }))
  const check = await createSmtpCheckerProvider(BASE, 'TOKEN', fn).verifyOne(' Jane@Gmail.com ')
  assert.equal(calls[0].url, 'http://100.97.72.115:8790/verify')
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer TOKEN')
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { email: 'jane@gmail.com' })
  assert.equal(check.verdict, 'deliverable')
  assert.equal(check.provider, 'smtp-checker')
})

test('a deferred check (503) and an unreachable PC are retryable errors; a bad token is not', async () => {
  for (const [reply, retryable] of [
    [{ status: 503, body: { error: 'slow down' } }, true],
    [new TypeError('fetch failed'), true],
    [{ status: 401, body: { error: 'Unauthorized' } }, false],
  ] as const) {
    const { fn } = fakeFetch(() => reply)
    await assert.rejects(
      () => createSmtpCheckerProvider(BASE, 'T', fn).verifyOne('a@gmail.com'),
      (err: unknown) => err instanceof VerifierError && err.retryable === retryable
    )
  }
})

test('bulk jobs: create, poll while running, read results when completed', async () => {
  let polls = 0
  const { fn, calls } = fakeFetch((call) => {
    if (call.url.endsWith('/jobs')) return { status: 201, body: { id: 'a1b2', total: 2, status: 'waiting' } }
    polls++
    return polls === 1
      ? { body: { id: 'a1b2', status: 'running', total: 2, checked: 1 } }
      : {
          body: {
            id: 'a1b2',
            status: 'completed',
            total: 2,
            checked: 2,
            results: [
              { email: 'a@gmail.com', verdict: 'deliverable' },
              { email: 'b@aol.com', verdict: 'unknown', providerStatus: 'yahoo_hosted' },
            ],
          },
        }
  })
  const p = createSmtpCheckerProvider(BASE, 'T', fn)
  const task = await p.createBulkTask(['a@gmail.com', 'b@aol.com'], 'list')
  assert.equal(task.taskId, 'a1b2')
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { emails: ['a@gmail.com', 'b@aol.com'], name: 'list' })
  const running = await p.getBulkTask('a1b2')
  assert.equal(running.state, 'running')
  assert.equal(running.results, undefined)
  const done = await p.getBulkTask('a1b2')
  assert.equal(done.state, 'completed')
  assert.deepEqual(done.results?.map((r) => [r.email, r.verdict, r.providerStatus]), [
    ['a@gmail.com', 'deliverable', 'deliverable'],
    ['b@aol.com', 'unknown', 'yahoo_hosted'],
  ])
})

test('an unrecognised verdict from the checker is treated as unknown', () => {
  assert.equal(toMailboxCheck({ email: 'x@gmail.com', verdict: 'valid' }).verdict, 'unknown')
})

test('status reports what the checker covers', async () => {
  const { fn } = fakeFetch(() => ({ body: { ok: true, probeMx: ['google.com', 'googlemail.com'], jobs: { running: 1, waiting: 0 } } }))
  const s = await createSmtpCheckerProvider(BASE, 'T', fn).getStatus()
  assert.equal(s.online, true)
  assert.match(s.detail, /Google-hosted/)
  assert.match(s.detail, /1 job/)
})

test('large list uploads use compressed JSON with an intact address set', async () => {
  const emails = Array.from({ length: 49880 }, (_, i) => i + '@example.invalid')
  const { fn, calls } = fakeFetch(() => ({ status: 201, body: { id: 'job', total: emails.length } }))
  await createSmtpCheckerProvider('http://checker', 'test', fn).createBulkTask(emails)
  const init = calls[0].init!
  assert.equal(new Headers(init.headers).get('content-encoding'), 'gzip')
  assert.deepEqual(JSON.parse(gunzipSync(init.body as Uint8Array).toString()).emails, emails)
})

test('summary polling retries a lost response once and never retries authorization errors', async () => {
  for (const failure of [new TypeError('connection lost'), { status: 401, body: {} }]) {
    let count = 0
    const { fn } = fakeFetch(() => ++count === 1 ? failure : { body: { status: 'running', total: 49019, checked: 311 } })
    const poll = createSmtpCheckerProvider(BASE, 'T', fn).getBulkTask('job')
    if (failure instanceof Error) {
      assert.equal((await poll).checked, 311)
      assert.equal(count, 2)
    } else {
      await assert.rejects(poll)
      assert.equal(count, 1)
    }
  }
})
