import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runJob } from './runner.mjs'

const refused = () => { throw Object.assign(new Error('sensitive'), { code: 'ECONNREFUSED' }) }
const ok = body => ({ status: 200, body })

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dispatch-runner-'))
  t.after(() => {
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name))
    rmdirSync(dir)
  })
  let now = Date.parse('2026-12-20T00:00:01Z')
  const logs = []
  const delays = []
  const secret = 'sensitive'
  return {
    dir, logs, delays,
    advance: ms => { now += ms },
    report: id => JSON.parse(readFileSync(join(dir, id + '.json'), 'utf8')),
    run: (id, send) => runJob(id, {
      dir, secret, send, log: event => logs.push(event),
      sleep: ms => { delays.push(ms); now += ms }, now: () => now,
    }),
  }
}

test('claims before posting, retries only a refused connection and rejects a replay', async t => {
  const f = fixture(t)
  let posts = 0
  const id = 'resume-blasts'
  const send = () => {
    assert.equal(f.report(id).state, 'running')
    if (++posts === 1) refused()
    return ok({ ok: true, results: [] })
  }
  assert.equal(await f.run(id, send), true)
  assert.equal(await f.run(id, send), true)
  assert.equal(posts, 2)
  assert.deepEqual(f.delays, [5000])
  assert.deepEqual(f.logs.map(e => e.state), ['running', 'retrying', 'running', 'idle', 'duplicate'])
  assert.equal(f.report(id).attempts, 2)
  assert.doesNotMatch(JSON.stringify(f.logs), /sensitive/)
})

test('dashboard down produces a durable alert and retains the last failure on recovery', async t => {
  const f = fixture(t)
  const id = 'reconcile-verifications'
  assert.equal(await f.run(id, refused), false)
  assert.deepEqual(f.delays, [5000, 15000, 45000])
  assert.equal(f.report(id).state, 'failed')
  f.advance(300_000)
  assert.equal(await f.run(id, () => ok({ ok: true })), true)
  assert.equal(f.report(id).state, 'ok')
  assert.match(f.report(id).lastFailure.detail, /four attempts/)
})

test('no replay after an uncertain delivery, HTTP error, redirect or malformed response', async t => {
  const f = fixture(t)
  const handlers = [
    () => { throw Object.assign(new Error('sensitive'), { code: 'ECONNRESET' }) },
    () => ({ status: 500, body: { error: 'sensitive' } }),
    () => ({ status: 302 }),
    () => ok(undefined),
    () => ok({ ok: true, results: [{ failed: 1 }] }),
  ]
  for (const send of handlers) {
    assert.equal(await f.run('resume-blasts', send), false)
    assert.equal(await f.run('resume-blasts', () => ok({ ok: true, results: [] })), false)
    f.advance(300_000)
  }
  assert.deepEqual(f.delays, [])
  assert.doesNotMatch(JSON.stringify(f.logs), /sensitive/)
})

test('no seed accounts is idle, mailbox and placement failures remain visible on HTTP 200', async t => {
  const f = fixture(t)
  const id = 'inbox-placement-scan'
  assert.equal(await f.run(id, () => ok({ ok: true, seedAccountsCount: 0, probesSent: [] })), true)
  assert.equal(f.report(id).state, 'idle')
  f.advance(900_000)
  assert.equal(await f.run(id, () => ok({
    ok: true, seedAccountsCount: 1, checked: { loginFailures: ['sensitive'] }, domainProbes: [], probesSent: [],
  })), false)
  assert.equal(await f.run('bounce-guard', () => ok({ evaluations: [{ actionTaken: 'pause_failed' }] })), false)
  assert.equal(await f.run('process-bounces', () => ok({ errors: [], replies: { error: 'sensitive' } })), false)
  const scan = fixture(t)
  assert.equal(await scan.run('process-bounces', () => ok({ errors: [{ message: 'self-signed certificate sensitive' }], replies: { errors: [] } })), false)
  assert.match(scan.report('process-bounces').detail, /IMAP certificate/)
  assert.doesNotMatch(JSON.stringify(scan.logs), /sensitive/)
  assert.doesNotMatch(JSON.stringify(f.logs), /sensitive/)
})

test('daily slot rolls at 00:05 UTC, even after an execution on the previous schedule', async t => {
  const f = fixture(t)
  let posts = 0
  const tick = () => f.run('warmup-advance', () => {
    posts++
    return ok({ ok: true, domains: [] })
  })
  await tick()
  f.advance(290_000)
  await tick()
  assert.equal(posts, 1)
  f.advance(10_000)
  await tick()
  assert.equal(posts, 2)
})

test('unknown tasks and damaged state cannot start a request', async t => {
  const f = fixture(t)
  let posts = 0
  const send = () => { posts++ }
  await assert.rejects(f.run('../anything', send))
  writeFileSync(join(f.dir, 'bounce-guard.json'), '{')
  await assert.rejects(f.run('bounce-guard', send))
  assert.equal(posts, 0)
})
