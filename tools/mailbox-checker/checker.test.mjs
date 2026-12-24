import { gzipSync } from 'node:zlib'
// Run: node --test tools/mailbox-checker/checker.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { appendFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { classifyRcptReply, createChecker, createServer, loadConfig, mxIsProbeable, parseReply } from './checker.mjs'

// A stand-in for a Google MX: knows two mailboxes, can be told to defer.
function fakeMx() {
  const users = new Set(['alive@gmail.com', 'boss@workspace.example'])
  const transcript = []
  let deferNext = 0
  const server = net.createServer((sock) => {
    sock.setEncoding('utf8')
    sock.write('220 mx.fake ESMTP\r\n')
    let buf = ''
    sock.on('data', (d) => {
      buf += d
      let i
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 2)
        transcript.push(line)
        const up = line.toUpperCase()
        if (up.startsWith('EHLO')) sock.write('250-mx.fake\r\n250-SIZE 35882577\r\n250 SMTPUTF8\r\n')
        else if (up.startsWith('MAIL FROM')) sock.write('250 2.1.0 OK\r\n')
        else if (up.startsWith('RCPT TO')) {
          const addr = line.match(/<([^>]+)>/)?.[1]
          if (deferNext > 0) {
            deferNext--
            sock.write('421 4.7.0 Try again later, closing connection\r\n')
            sock.end()
          } else if (users.has(addr)) sock.write('250 2.1.5 OK\r\n')
          else sock.write('550-5.1.1 The email account that you tried to reach does not exist.\r\n550 5.1.1 Please try double-checking\r\n')
        } else if (up.startsWith('QUIT')) {
          sock.write('221 2.0.0 closing\r\n')
          sock.end()
        } else sock.write('502 5.5.1 Unrecognized command\r\n')
      }
    })
    sock.on('error', () => {})
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: server.address().port, transcript, defer: (n) => (deferNext = n) })
    )
  )
}

// Test-only reading of replies; the real policy is classifyRcptReply.
const fixtureClassify = (r) => (r.code === 250 ? 'deliverable' : r.code === 421 ? 'retry' : r.code === 550 ? 'undeliverable' : 'unknown')

const MX = {
  'gmail.com': '127.0.0.1',
  'workspace.example': '127.0.0.1',
  'yahoo.com': 'mta5.am0.yahoodns.net',
  'comcast.net': 'mx1.mxge.comcast.net',
}
const resolveMx = async (domain) => {
  if (domain === 'nowhere.invalid') throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' })
  return MX[domain] ? [{ exchange: MX[domain], priority: 5 }] : []
}

const dirs = []
async function setup(extra = {}) {
  const mx = await fakeMx()
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'checker-'))
  dirs.push(dataDir)
  const config = {
    ...loadConfig({}),
    probeMxSuffixes: ['127.0.0.1'],
    smtpPort: mx.port,
    minProbeIntervalMs: 0,
    backoffMs: 20,
    timeoutMs: 3000,
    token: 't'.repeat(32),
    dataDir,
    ...extra,
  }
  const checker = createChecker(config, { resolveMx, classify: fixtureClassify, log: () => {} })
  return { mx, config, checker }
}
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

test('parseReply joins multi-line replies and finds the enhanced code', () => {
  assert.deepEqual(parseReply(['550-5.1.1 The email account', '550 5.1.1 does not exist']), {
    code: 550,
    enhanced: '5.1.1',
    text: '5.1.1 The email account 5.1.1 does not exist',
  })
})

test('classifyRcptReply: the clear-cut replies (Gmail wording)', () => {
  const r = (line) => parseReply([line])
  assert.equal(classifyRcptReply(r('250 2.1.5 OK x1-20020a.12 - gsmtp')), 'deliverable')
  assert.equal(classifyRcptReply(r("550 5.1.1 The email account that you tried to reach does not exist.")), 'undeliverable')
  assert.equal(classifyRcptReply(r('421 4.7.0 Try again later, closing connection.')), 'retry')
  // A block aimed at the checker's IP says nothing about the mailbox.
  assert.notEqual(classifyRcptReply(r('550 5.7.1 Service unavailable, Client host blocked using Spamhaus')), 'undeliverable')
  assert.notEqual(classifyRcptReply(r('')), 'deliverable')
})

test('classifyRcptReply: disabled, full, rate-limited, and servers without enhanced codes', () => {
  const r = (line) => parseReply([line])
  assert.equal(classifyRcptReply(r('550 5.2.1 The email account that you tried to reach is disabled.')), 'undeliverable')
  assert.equal(classifyRcptReply(r('552 5.2.2 The email account that you tried to reach is over quota.')), 'risky')
  assert.equal(classifyRcptReply(r("452 4.2.2 The recipient's inbox is out of storage space.")), 'risky')
  assert.equal(classifyRcptReply(r('450 4.2.1 The user you are trying to contact is receiving mail too quickly.')), 'retry')
  assert.equal(classifyRcptReply(r('550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup')), 'undeliverable')
  assert.equal(classifyRcptReply(r('550 5.7.25 [1.2.3.4] The IP address sending this message does not have a PTR record')), 'unknown')
  assert.equal(classifyRcptReply(r('550 No such user here')), 'undeliverable')
  assert.equal(classifyRcptReply(r('550 Access denied')), 'unknown')
})

test('only MX hosts on the allow-list are probed', () => {
  assert.equal(mxIsProbeable('gmail-smtp-in.l.google.com', ['google.com']), true)
  assert.equal(mxIsProbeable('aspmx.l.google.com.', ['google.com']), true)
  assert.equal(mxIsProbeable('evilgoogle.com', ['google.com']), false)
  assert.equal(mxIsProbeable('mta5.am0.yahoodns.net', ['google.com']), false)
})

test('a single check: real, missing, Yahoo-hosted, other ISP, no domain', async () => {
  const { mx, checker } = await setup()
  try {
    assert.equal((await checker.verifyOne('Alive@Gmail.com')).verdict, 'deliverable')
    assert.equal((await checker.verifyOne('ghost@gmail.com')).verdict, 'undeliverable')
    const y = await checker.verifyOne('someone@yahoo.com')
    assert.equal(y.verdict, 'unknown')
    assert.equal(y.providerStatus, 'yahoo_hosted')
    assert.equal((await checker.verifyOne('someone@comcast.net')).providerStatus, 'not_checkable')
    assert.equal((await checker.verifyOne('a@nowhere.invalid')).verdict, 'undeliverable')
    // Never sends a message: no DATA command ever reaches the server.
    assert.ok(mx.transcript.some((l) => l === 'MAIL FROM:<>'))
    assert.ok(!mx.transcript.some((l) => /^DATA/i.test(l)))
  } finally {
    checker.stop()
    mx.server.close()
  }
})

test('a job checks every address, detects catch-all domains, and survives a deferral', async () => {
  const { mx, checker } = await setup()
  checker.start()
  try {
    mx.defer(1) // the first RCPT is told to come back later
    const job = checker.createJob(['alive@gmail.com', 'ghost@gmail.com', 'x@yahoo.com', 'boss@workspace.example', 'ALIVE@gmail.com'], 'test')
    assert.equal(job.total, 4)
    let view
    for (let i = 0; i < 200; i++) {
      view = checker.getJob(job.id)
      if (view.status === 'completed') break
      await new Promise((r) => setTimeout(r, 25))
    }
    assert.equal(view.status, 'completed')
    const by = Object.fromEntries(view.results.map((r) => [r.email, r]))
    assert.equal(by['alive@gmail.com'].verdict, 'deliverable')
    assert.equal(by['ghost@gmail.com'].verdict, 'undeliverable')
    assert.equal(by['x@yahoo.com'].providerStatus, 'yahoo_hosted')
    // workspace.example's made-up address was rejected, so it isn't catch-all.
    assert.equal(by['boss@workspace.example'].verdict, 'deliverable')
    assert.ok(mx.transcript.some((l) => /RCPT TO:<zz[0-9a-f]{12}-nonexistent@workspace\.example>/.test(l)))
  } finally {
    checker.stop()
    mx.server.close()
  }
})

test('the HTTP API needs the token; a deferred single check is a 503', async () => {
  const { mx, config, checker } = await setup()
  const server = createServer(checker, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const auth = { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' }
  try {
    assert.equal((await fetch(`${base}/health`)).status, 401)
    assert.equal((await fetch(`${base}/health`, { headers: { Authorization: 'Bearer nope' } })).status, 401)
    assert.equal((await fetch(`${base}/health`, { headers: auth })).status, 200)

    const ok = await fetch(`${base}/verify`, { method: 'POST', headers: auth, body: JSON.stringify({ email: 'alive@gmail.com' }) })
    assert.equal((await ok.json()).verdict, 'deliverable')

    mx.defer(1)
    const deferred = await fetch(`${base}/verify`, { method: 'POST', headers: auth, body: JSON.stringify({ email: 'ghost@gmail.com' }) })
    assert.equal(deferred.status, 503)

    const created = await fetch(`${base}/jobs`, { method: 'POST', headers: auth, body: JSON.stringify({ emails: ['x@yahoo.com'] }) })
    assert.equal(created.status, 201)
    const { id } = await created.json()
    assert.equal((await fetch(`${base}/jobs/${id}`, { headers: auth })).status, 200)
    assert.deepEqual(checker.snapshot(id, 0), { id, offset: 0, results: [] })
    assert.equal((await fetch(`${base}/jobs/${id}?offset=-1`, { headers: auth })).status, 400)
  } finally {
    server.close()
    checker.stop()
    mx.server.close()
  }
})

test('pause, restart with a torn tail, resume and cancel persist without rewriting input', async () => {
  const { checker, mx, config } = await setup()
  try {
    const job = checker.createJob(['one@example.invalid'], 'replay')
    const file = path.join(config.dataDir, job.id + '.jsonl')
    const input = readFileSync(file, 'utf8')
    checker.control(job.id, 'pause')
    checker.stop()
    appendFileSync(file, '{"incomplete":')
    const next = createChecker(config, { resolveMx })
    assert.equal(next.getJob(job.id).status, 'paused')
    assert.equal(next.control(job.id, 'resume').status, 'waiting')
    assert.equal(next.control(job.id, 'cancel').status, 'cancelled')
    assert.throws(() => next.control(job.id, 'resume'), /state/)
    const journal = readFileSync(file, 'utf8')
    assert.ok(journal.startsWith(input))
    assert.equal(journal.match(/one@example.invalid/g).length, 1)
    assert.equal(createChecker(config).getJob(job.id).status, 'cancelled')
    next.stop()
  } finally { checker.stop(); mx.server.close() }
})

test('421 backoff survives a restart and the job can be paused while waiting', async () => {
  const { checker, mx, config } = await setup({ backoffMs: 2000 })
  try {
    mx.defer(1)
    const { id } = checker.createJob(['alive@gmail.com'], 'backoff')
    checker.start()
    for (let i = 0; i < 80 && !checker.getJob(id).telemetry.pausedUntil; i++) await new Promise(r => setTimeout(r, 10))
    assert.ok(checker.getJob(id).telemetry.pausedUntil)
    checker.control(id, 'pause')
    checker.stop()
    const next = createChecker(config, { resolveMx })
    assert.equal(next.getJob(id).telemetry.limits.length, 1)
    assert.equal(next.getJob(id).status, 'paused')
    next.stop()
  } finally { checker.stop(); mx.server.close() }
})

test('bulk uploads accept gzip, acknowledge counts only and reuse unfinished jobs', async () => {
  const { mx, config, checker } = await setup()
  const server = createServer(checker, config)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const emails = Array.from({ length: 49880 }, (_, i) => i + '@example.invalid')
  const submit = body => fetch('http://127.0.0.1:' + server.address().port + '/jobs', {
    method: 'POST', headers: { Authorization: 'Bearer ' + config.token, 'Content-Encoding': 'gzip' }, body,
  })
  try {
    const body = gzipSync(JSON.stringify({ emails }))
    const first = await submit(body)
    assert.equal(first.status, 201)
    const ack = await first.json()
    assert.equal(ack.total, emails.length)
    assert.ok(ack.id)
    assert.equal(ack.emails, undefined)
    assert.equal((await (await submit(body)).json()).id, ack.id)
    assert.equal((await submit(gzipSync(Buffer.alloc(17 * 1024 * 1024)))).status, 413)
  } finally {
    server.close()
    checker.stop()
    mx.server.close()
  }
})

test('three lists take turns on one shared lease and later lists wait for capacity', async () => {
  const { checker, mx } = await setup()
  try {
    const jobs = ['a','b','c','d'].map(key => checker.createJob(
      Array.from({length: 5}, (_, i) => key + i + '@gmail.com'), key))
    checker.start()
    await new Promise(r => setImmediate(r))
    assert.equal(checker.health().jobs.running, 3)
    assert.equal(checker.health().jobs.waiting, 1)
    for (let i=0; i<200 && jobs.some(j => checker.getJob(j.id).status !== 'completed'); i++)
      await new Promise(r => setTimeout(r, 10))
    const order = mx.transcript.filter(line => line.startsWith('RCPT')).map(line => line.split('<')[1][0])
    assert.deepEqual(order.slice(0, 6), ['a','b','c','a','b','c'])
    assert.equal(order.length, 20)
    assert.ok(jobs.every(j => checker.getJob(j.id).checked === 5))
  } finally { checker.stop(); mx.server.close() }
})
