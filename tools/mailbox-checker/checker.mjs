#!/usr/bin/env node
/**
 * Free mailbox checker for Dispatch.
 *
 * Asks the recipient's own mail server whether a mailbox exists:
 *   connect MX:25 -> EHLO -> MAIL FROM:<> -> RCPT TO:<address> -> QUIT
 * No message is ever sent.
 *
 * What it can and can't check (measured 2026-12-14 from this PC's home IP):
 *   - Google-hosted mail (gmail.com and Google Workspace domains) answers
 *     RCPT honestly: 250 for a real mailbox, 550 5.1.1 for a missing one.
 *   - Yahoo-hosted mail (yahoo, aol, att, sbcglobal, bellsouth, verizon ...)
 *     refuses home IPs (550 5.7.25 FCrDNS) and, even from a clean server,
 *     accepts every address at RCPT time. No SMTP check can confirm it.
 *   - Comcast refuses home IPs at the banner; iCloud rejects them (Spamhaus PBL).
 * So only MX hosts matching CHECKER_PROBE_MX are probed; every other address
 * comes back "unknown" with the reason, never "deliverable".
 *
 * Run: node checker.mjs   (settings in .env next to this file; see README.md)
 * HTTP API (Bearer token): GET /health, POST /verify {email},
 *   POST /jobs {emails, name}, GET /jobs/<id>
 */
import http from 'node:http'
import net from 'node:net'
import dnsPromises from 'node:dns/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, appendFileSync, truncateSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const VERSION = '2.3.0'

// ---------------------------------------------------------------- config

export function loadConfig(env = process.env) {
  const num = (v, d) => (v === undefined || v === '' ? d : Number(v))
  return {
    host: env.CHECKER_HOST || '127.0.0.1',
    port: num(env.CHECKER_PORT, 8790),
    token: env.CHECKER_TOKEN || '',
    helo: env.CHECKER_HELO || os.hostname().toLowerCase(),
    /** Only MX hosts ending in one of these are probed. */
    probeMxSuffixes: (env.CHECKER_PROBE_MX || 'google.com,googlemail.com')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    /** Minimum gap between any two RCPT commands, across all work. */
    minProbeIntervalMs: num(env.CHECKER_MIN_INTERVAL_MS, 1000),
    rcptPerConnection: num(env.CHECKER_RCPT_PER_CONNECTION, 20),
    timeoutMs: num(env.CHECKER_TIMEOUT_MS, 20_000),
    smtpPort: num(env.CHECKER_SMTP_PORT, 25),
    /** First pause after a mail server says "slow down"; doubles up to 1h. */
    backoffMs: num(env.CHECKER_BACKOFF_MS, 5 * 60_000),
    maxAttempts: num(env.CHECKER_MAX_ATTEMPTS, 3),
    dataDir: env.CHECKER_DATA_DIR || path.join(HERE, 'data'),
  }
}

/** Reads KEY=VALUE lines from a .env file into process.env (without overriding). */
export function loadDotEnv(file) {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
}

// ---------------------------------------------------------------- SMTP replies

/** Joins a (possibly multi-line) SMTP reply into {code, enhanced, text}. */
export function parseReply(lines) {
  const last = lines[lines.length - 1] || ''
  const code = Number(last.slice(0, 3)) || 0
  const text = lines.map((l) => l.slice(4)).join(' ').replace(/\s+/g, ' ').trim()
  const m = text.match(/\b([245])\.(\d{1,3})\.(\d{1,3})\b/)
  return { code, enhanced: m ? `${m[1]}.${m[2]}.${m[3]}` : null, text }
}

/**
 * What a RCPT TO reply says about the mailbox. This is the one place that
 * turns a mail server's answer into a verdict, so it decides what Dispatch
 * calls valid, what gets suppressed forever, and what is asked again later.
 *
 * Returns 'deliverable' | 'undeliverable' | 'risky' | 'unknown', or 'retry'
 * when the server is pushing back on us rather than answering about the
 * mailbox: that pauses this mail server (5 min, doubling) and asks again,
 * up to CHECKER_MAX_ATTEMPTS, after which the address ends as 'unknown'.
 *
 *   'deliverable'    is the only verdict that is ever sent to.
 *   'undeliverable'  is added to the suppression list: never mailed again.
 *
 * reply = { code: 550, enhanced: '5.1.1' | null, text: 'The email account ...' }
 * Real replies from Gmail's MX: 250 2.1.5 OK | 550 5.1.1 account does not
 * exist | 550 5.2.1 account disabled | 552 5.2.2 over quota | 450 4.2.1
 * receiving mail too quickly | 421 4.7.0 try again later | 550 5.7.1 /
 * 5.7.25 / 5.7.26 policy blocks aimed at the sender's IP.
 */
export function classifyRcptReply(reply) {
  const code = reply?.code || 0
  const enhanced = reply?.enhanced || null
  if (code >= 200 && code < 300) return 'deliverable' // 250 OK, 251 will forward
  if (code === 452 && enhanced === '4.2.2') return 'risky' // recipient inbox out of storage, not a rate limit
  if (code >= 400 && code < 500) return 'retry' // rate limits, greylisting, busy
  if (code < 500 || code >= 600) return 'unknown' // no reply, or nonsense

  // 5xx: the enhanced code (RFC 3463) says whose problem it is.
  if (enhanced) {
    if (MAILBOX_GONE.has(enhanced)) return 'undeliverable'
    if (enhanced === '5.2.2') return 'risky' // over quota: often abandoned, may recover
    return 'unknown' // 5.7.x policy blocks are about our IP, not the mailbox
  }
  // Old servers send no enhanced code: trust only explicit "no such user" wording.
  return /\b(no such (user|mailbox|recipient)|user unknown|unknown (user|recipient)|does ?n[o']t exist|recipient not found)\b/i.test(reply.text || '')
    ? 'undeliverable'
    : 'unknown'
}

/**
 * Enhanced codes that mean "this address will never accept mail".
 *   5.1.1 no such mailbox      5.1.2 no such domain    5.1.3 bad address syntax
 *   5.1.6 mailbox has moved     5.1.10 recipient not found (Microsoft)
 *   5.2.1 account disabled (Gmail: "The email account ... is disabled")
 * Not here: 5.1.7 / 5.1.8 are about the sender's address, i.e. us.
 */
const MAILBOX_GONE = new Set(['5.1.1', '5.1.2', '5.1.3', '5.1.6', '5.1.10', '5.2.1'])

const STATUS_REASON = {
  deliverable: 'Mail server confirmed the mailbox exists',
  undeliverable: 'Mail server says this mailbox does not exist',
  risky: 'Mail server gave a warning about this mailbox',
  unknown: 'Mail server did not give a clear answer',
}

// ---------------------------------------------------------------- MX policy

export function isYahooHosted(mxHost) {
  return /(^|\.)yahoodns\.net$/i.test(mxHost)
}

export function mxIsProbeable(mxHost, suffixes) {
  const h = (mxHost || '').toLowerCase().replace(/\.$/, '')
  return suffixes.some((s) => h === s || h.endsWith(`.${s}`))
}

/** Domains whose mailboxes are known not to be catch-all (skip that probe). */
const NOT_CATCH_ALL = new Set(['gmail.com', 'googlemail.com'])

function uncheckableReason(mxHost) {
  if (isYahooHosted(mxHost)) {
    return 'Yahoo/AOL-hosted: these servers accept every address during the SMTP check, so no free check can confirm the mailbox'
  }
  return `Hosted at ${mxHost}, which this checker can't query from its home connection (needs a server with port 25 and reverse DNS)`
}

// ---------------------------------------------------------------- SMTP client

export class SmtpConnection {
  constructor(socket, timeoutMs) {
    this.socket = socket
    this.timeoutMs = timeoutMs
    this.buffer = ''
    this.lines = []
    this.waiter = null
    this.closedError = null
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      this.buffer += chunk
      let idx
      while ((idx = this.buffer.indexOf('\n')) >= 0) {
        this.lines.push(this.buffer.slice(0, idx).replace(/\r$/, ''))
        this.buffer = this.buffer.slice(idx + 1)
      }
      this.flush()
    })
    const fail = (err) => {
      this.closedError = err || new Error('Connection closed')
      if (this.waiter) {
        const { reject, timer } = this.waiter
        this.waiter = null
        clearTimeout(timer)
        reject(this.closedError)
      }
    }
    socket.on('error', fail)
    socket.on('close', () => fail(null))
  }

  static connect(host, port, timeoutMs) {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host, port })
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new Error(`Connect to ${host}:${port} timed out`))
      }, timeoutMs)
      socket.once('connect', () => {
        clearTimeout(timer)
        resolve(new SmtpConnection(socket, timeoutMs))
      })
      socket.once('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })
  }

  flush() {
    if (!this.waiter) return
    const end = this.lines.findIndex((l) => /^\d{3}(?: |$)/.test(l))
    if (end < 0) return
    const replyLines = this.lines.splice(0, end + 1)
    const { resolve, timer } = this.waiter
    this.waiter = null
    clearTimeout(timer)
    resolve(parseReply(replyLines))
  }

  readReply() {
    if (this.closedError && this.lines.length === 0) return Promise.reject(this.closedError)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null
        this.socket.destroy()
        reject(new Error('SMTP reply timed out'))
      }, this.timeoutMs)
      this.waiter = { resolve, reject, timer }
      this.flush()
    })
  }

  command(line) {
    this.socket.write(`${line}\r\n`)
    return this.readReply()
  }

  close() {
    try {
      this.socket.write('QUIT\r\n')
    } catch {}
    this.socket.end()
    setTimeout(() => this.socket.destroy(), 1000).unref()
  }
}

// ---------------------------------------------------------------- checker

class SessionError extends Error {
  constructor(message, reply, retry) {
    super(message)
    this.reply = reply
    this.retry = retry
  }
}

export function createChecker(config, deps = {}) {
  const resolveMx = deps.resolveMx || ((domain) => dnsPromises.resolveMx(domain))
  const now = deps.now || (() => Date.now())
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const log = deps.log || ((...a) => console.log(new Date().toISOString(), ...a))
  const classify = deps.classify || classifyRcptReply

  const jobs = new Map()
  const hostPausedUntil = new Map()
  const hostBackoff = new Map()
  let lastProbeAt = 0
  let paceChain = Promise.resolve()
  let wake = null
  let stopped = false

  // ---- persistence
  mkdirSync(config.dataDir, { recursive: true })
  const journal = id => path.join(config.dataDir, id + '.jsonl')
  const append = (id, event) => appendFileSync(journal(id), JSON.stringify(event) + '\n', { flush: true, mode: 0o600 })
  function replay(id, apply) {
    const bytes = readFileSync(journal(id))
    const end = bytes.lastIndexOf(10) + 1
    if (end < bytes.length) truncateSync(journal(id), end)
    for (const line of bytes.subarray(0, end).toString('utf8').split('\n')) if (line) apply(JSON.parse(line))
  }
  const files = readdirSync(config.dataDir)
  for (const f of files.filter(f => /^[0-9a-f-]{36}\.json$/.test(f))) {
    const job = JSON.parse(readFileSync(path.join(config.dataDir, f), 'utf8'))
    if (f !== job.id + '.json') throw new Error('Job filename mismatch')
    jobs.set(job.id, job)
  }
  for (const f of files.filter(f => /^[0-9a-f-]{36}\.jsonl$/.test(f))) {
    const id = f.slice(0, -6)
    replay(id, event => {
      if (event.job) jobs.set(id, event.job)
      const job = jobs.get(id)
      if (!job || job.id !== id) throw new Error('Missing job header')
      if (event.result) job.results[event.result.email] = event.result
      if (event.state) Object.assign(job, event.state)
    })
  }
  const saveJob = job => append(job.id, { state: { status: job.status, error: job.error } })
  const group = host => /(^|\.)(google|googlemail)\.com$/i.test(host) ? 'google' : host
  const cooldown = new Map()
  const restoreLimit = ({ host, delay, until }) => {
    hostBackoff.set(host, delay)
    hostPausedUntil.set(host, until)
    cooldown.set(group(host), Math.max(until, cooldown.get(group(host)) || 0))
  }
  if (files.includes('limits.jsonl')) replay('limits', restoreLimit)
  const pausedUntil = host => Math.max(hostPausedUntil.get(host) || 0, cooldown.get(group(host)) || 0)

  // ---- pacing: one RCPT at a time, at least minProbeIntervalMs apart
  function pace() {
    const turn = paceChain.then(async () => {
      const wait = lastProbeAt + config.minProbeIntervalMs - now()
      if (wait > 0) await sleep(wait)
      lastProbeAt = now()
    })
    paceChain = turn.catch(() => {})
    return turn
  }

  async function waitForHost(mxHost, active) {
    while (!stopped && active() && pausedUntil(mxHost) > now()) {
      await sleep(Math.min(1000, pausedUntil(mxHost) - now()))
    }
  }

  function pauseHost(mxHost) {
    const delay = Math.min((hostBackoff.get(mxHost) || config.backoffMs / 2) * 2, 3600_000)
    const limit = { host: mxHost, delay, until: now() + delay }
    restoreLimit(limit)
    append('limits', limit)
  }

  // ---- DNS
  const TRANSIENT_DNS = new Set(['ECONNREFUSED', 'ETIMEOUT', 'ESERVFAIL', 'EAI_AGAIN', 'ECONNRESET'])
  const fallbackResolver = deps.resolveMx
    ? null
    : (() => {
        const r = new dnsPromises.Resolver({ timeout: 5000, tries: 2 })
        r.setServers(['1.1.1.1', '8.8.8.8'])
        return r
      })()

  async function resolveMxWithRetry(domain) {
    let lastErr = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await resolveMx(domain)
      } catch (err) {
        if (!err || !TRANSIENT_DNS.has(err.code)) throw err
        lastErr = err
        log(`DNS MX transient error for ${domain} (attempt ${attempt + 1}/3): ${err.code}`)
        if (fallbackResolver) {
          try {
            return await fallbackResolver.resolveMx(domain)
          } catch (fbErr) {
            if (!fbErr || !TRANSIENT_DNS.has(fbErr.code)) throw fbErr
            lastErr = fbErr
            log(`DNS MX fallback error for ${domain} (attempt ${attempt + 1}/3): ${fbErr.code}`)
          }
        }
        if (attempt < 2) await sleep(250 * (attempt + 1) * (attempt + 1))
      }
    }
    throw lastErr
  }

  async function lookupMx(domain, cache) {
    if (cache?.has(domain)) return cache.get(domain)
    let result
    try {
      const records = await resolveMxWithRetry(domain)
      const sorted = (records || []).filter((r) => r.exchange && r.exchange !== '.').sort((a, b) => a.priority - b.priority)
      result = sorted.length
        ? { mxHost: sorted[0].exchange.toLowerCase().replace(/\.$/, '') }
        : { verdict: 'undeliverable', providerStatus: 'no_mx', reason: 'Domain has no mail server (MX)' }
    } catch (err) {
      result =
        err && (err.code === 'ENOTFOUND' || err.code === 'ENODATA')
          ? { verdict: 'undeliverable', providerStatus: 'no_mx', reason: 'Domain has no mail server (MX)' }
          : { verdict: 'unknown', providerStatus: 'dns_error', reason: `DNS lookup failed (${err?.code || err?.message})` }
    }
    if (result.providerStatus !== 'dns_error') cache?.set(domain, result)
    return result
  }

  // ---- SMTP sessions
  async function openSession(mxHost) {
    let conn
    try {
      conn = await SmtpConnection.connect(mxHost, config.smtpPort, config.timeoutMs)
    } catch (err) {
      throw new SessionError(`Could not connect to ${mxHost}: ${err.message}`, null, true)
    }
    const expect = async (reply, ok, step) => {
      if (reply.code !== ok) {
        conn.close()
        throw new SessionError(`${mxHost} refused ${step}: ${reply.code} ${reply.text}`, reply, reply.code >= 400 && reply.code < 500)
      }
    }
    try {
      await expect(await conn.readReply(), 220, 'the connection')
      let r = await conn.command(`EHLO ${config.helo}`)
      if (r.code >= 500) r = await conn.command(`HELO ${config.helo}`)
      await expect(r, 250, 'EHLO')
      await expect(await conn.command('MAIL FROM:<>'), 250, 'MAIL FROM')
    } catch (err) {
      conn.close()
      if (err instanceof SessionError) throw err
      throw new SessionError(`${mxHost}: ${err.message}`, null, true)
    }
    return { conn, mxHost, rcpts: 0 }
  }

  /** One RCPT on an open session; returns the classification and reply. */
  async function rcpt(session, email, active) {
    await pace()
    if (stopped || !active() || pausedUntil(session.mxHost) > now()) throw new Error('Suspended')
    const reply = await session.conn.command(`RCPT TO:<${email}>`)
    session.rcpts++
    return { outcome: classify(reply), reply }
  }

  function result(email, verdict, providerStatus, reason, extra = {}) {
    return {
      email,
      verdict,
      providerStatus,
      reason,
      provider: 'smtp-checker',
      isCatchAll: false,
      isDisposable: false,
      isRoleAccount: false,
      checkedAt: new Date(now()).toISOString(),
      ...extra,
    }
  }

  function fromReply(email, outcome, reply, mxHost) {
    const status = `smtp_${reply.code}${reply.enhanced ? `_${reply.enhanced}` : ''}`
    return result(email, outcome, status, `${STATUS_REASON[outcome]} (${reply.code} ${reply.text.slice(0, 140)})`, { mx: mxHost })
  }

  /**
   * Checks a group of addresses that share one MX host, reusing connections.
   * `onResult(email, result)` is called per address. Addresses the server
   * keeps deferring end as 'unknown' after maxAttempts.
   */
  // Use DNS-selected hosts only. A shared lease enforces the global pace
  // and rate limits even when an interactive check overlaps a bulk job.
  const idle = new Map()
  function borrow(host) {
    const slot = idle.get(host)
    if (!slot) return null
    clearTimeout(slot.timer)
    idle.delete(host)
    return slot.session.conn.closedError ? null : slot.session
  }
  function release(session) {
    if (!session) return
    if (stopped || idle.size >= 5 || idle.has(session.mxHost) ||
        session.rcpts >= config.rcptPerConnection || pausedUntil(session.mxHost) > now()) {
      session.conn.close()
      return
    }
    const timer = setTimeout(() => {
      idle.delete(session.mxHost)
      session.conn.close()
    }, 12000)
    timer.unref()
    idle.set(session.mxHost, { session, timer })
  }
  let lease = Promise.resolve()
  async function probeGroup(mxHost, emails, onResult, { catchAllDomains, interactive = false, active = () => true } = {}) {
    const queue = emails.map((email) => ({ email, attempts: 0 }))
    let session = null
    const closeSession = () => {
      session?.conn.close()
      session = null
    }
    const maxAttempts = interactive ? 1 : config.maxAttempts
    while (queue.length > 0 && !stopped && active()) {
      const item = queue[0]
      // A single (send-time) check doesn't sit out a pause; the caller retries later.
      if (interactive && pausedUntil(mxHost) > now()) {
        onResult(item.email, result(item.email, 'unknown', 'smtp_error', `${mxHost} asked us to slow down; try again later`, { mx: mxHost }))
        queue.shift()
        continue
      }
      await waitForHost(mxHost, active)
      if (!active() || stopped) break
      const previous = lease
      let unlock
      lease = new Promise(resolve => { unlock = resolve })
      await previous
      try {
        if (stopped || !active() || pausedUntil(mxHost) > now()) continue
        session = borrow(mxHost)
        if (!session || session.rcpts >= config.rcptPerConnection) {
          closeSession()
          session = await openSession(mxHost)
        }
        // Workspace domains can accept every address: test one that can't exist.
        const domain = item.email.split('@')[1]
        if (catchAllDomains && !catchAllDomains.has(domain) && !NOT_CATCH_ALL.has(domain)) {
          const probe = `zz${randomBytes(6).toString('hex')}-nonexistent@${domain}`
          const { outcome } = await rcpt(session, probe, active)
          if (outcome === 'retry') throw new SessionError('deferred', null, true)
          catchAllDomains.set(domain, outcome === 'deliverable')
        }
        if (catchAllDomains?.get(domain)) {
          onResult(item.email, result(item.email, 'risky', 'catch_all', 'Domain accepts every address, so this mailbox cannot be confirmed', { mx: mxHost, isCatchAll: true }))
          queue.shift()
          continue
        }
        const { outcome, reply } = await rcpt(session, item.email, active)
        if (outcome === 'retry') throw new SessionError(`${mxHost} deferred: ${reply.code} ${reply.text}`, reply, true)
        hostBackoff.delete(mxHost)
        onResult(item.email, fromReply(item.email, outcome, reply, mxHost))
        queue.shift()
      } catch (err) {
        closeSession()
        if (err.message === 'Suspended') continue
        if (err.persist) throw err
        const retry = err instanceof SessionError ? err.retry : true
        item.attempts++
        log(`${mxHost}: ${err.message}`)
        if (retry) pauseHost(mxHost)
        if (!retry || item.attempts >= maxAttempts) {
          const reply = err.reply
          onResult(
            item.email,
            result(item.email, 'unknown', reply ? `smtp_${reply.code}` : 'smtp_error', `Could not check: ${err.message}`.slice(0, 240), { mx: mxHost })
          )
          queue.shift()
          // A server refusing us outright (5xx before RCPT) refuses every address.
          if (!retry && reply && reply.code >= 500) {
            for (const rest of queue.splice(0)) {
              onResult(rest.email, result(rest.email, 'unknown', `smtp_${reply.code}`, `Could not check: ${err.message}`.slice(0, 240), { mx: mxHost }))
            }
          }
        }
      } finally {
        release(session)
        session = null
        unlock()
      }
    }
  }

  /** Plans one address: either an immediate answer, or the MX host to ask. */
  async function plan(email, mxCache) {
    const domain = email.split('@')[1] || ''
    if (!/^[^<>\s@\x00-\x1f]+@[a-z0-9.-]+$/i.test(email)) return { done: result(email, 'undeliverable', 'invalid_syntax', 'Not an email address') }
    const mx = await lookupMx(domain, mxCache)
    if (mx.verdict) return { done: result(email, mx.verdict, mx.providerStatus, mx.reason) }
    if (!mxIsProbeable(mx.mxHost, config.probeMxSuffixes)) {
      return {
        done: result(email, 'unknown', isYahooHosted(mx.mxHost) ? 'yahoo_hosted' : 'not_checkable', uncheckableReason(mx.mxHost), { mx: mx.mxHost }),
      }
    }
    return { mxHost: mx.mxHost }
  }

  // ---- public API
  async function verifyOne(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase()
    const p = await plan(email, new Map())
    if (p.done) return p.done
    let out = null
    await probeGroup(p.mxHost, [email], (_e, r) => (out = r), { catchAllDomains: new Map(), interactive: true })
    return out
  }

  function createJob(rawEmails, name) {
    const emails = Array.from(new Set((rawEmails || []).map((e) => String(e).trim().toLowerCase()).filter((e) => e.includes('@'))))
    if (!emails.length || emails.length > 50000) throw Object.assign(new Error('Expected 1 to 50000 addresses'), { status: 400 })
    // A lost HTTP acknowledgement must not enqueue a second copy.
    const requested = new Set(emails)
    for (const existing of jobs.values()) {
      if (['waiting', 'running', 'paused'].includes(existing.status) &&
          existing.emails.length === emails.length && existing.emails.every(email => requested.has(email))) return existing
    }
    const job = {
      id: randomUUID(),
      name: String(name || '').slice(0, 120),
      status: 'waiting',
      createdAt: new Date(now()).toISOString(),
      emails,
      results: {},
      error: null,
    }
    append(job.id, { job })
    jobs.set(job.id, job)
    wake?.()
    return job
  }

  function jobView(job, withResults) {
    const results = Object.values(job.results)
    const totals = { deliverable: 0, risky: 0, undeliverable: 0, unknown: 0, uncheckable: 0, overQuota: 0 }
    for (const r of results) {
      totals[r.verdict]++
      if (['yahoo_hosted', 'not_checkable'].includes(r.providerStatus)) totals.uncheckable++
      if (/_(4|5)\.2\.2$/.test(r.providerStatus)) totals.overQuota++
    }
    const current = job.status === 'running' ? job.mx : null
    const until = current && pausedUntil(current) > now() ? pausedUntil(current) : null
    const rate = current && !until && job.started ? (results.length - job.baseline) * 1000 / Math.max(1000, now() - job.started) : 0
    const view = {
      id: job.id,
      name: job.name,
      status: job.status,
      total: job.emails.length,
      checked: results.length,
      telemetry: { ...totals, mx: current, pausedUntil: until ? new Date(until).toISOString() : null,
        perMinute: Math.round(rate * 60), etaSeconds: rate ? Math.ceil((job.emails.length - results.length) / rate) : null,
        limits: [...hostPausedUntil].filter(([,deadline]) => deadline > now()).map(([host,deadline]) => ({ host, until: new Date(deadline).toISOString() })) },
      error: job.error,
      createdAt: job.createdAt,
    }
    if (withResults && ['completed', 'failed', 'cancelled'].includes(job.status)) view.results = results
    return view
  }

  async function runJob(job) {
    job.status = 'running'
    const active = () => !stopped && job.status === 'running'
    job.started = now()
    job.baseline = Object.keys(job.results).length
    job.mx = null
    saveJob(job)
    log(`Job ${job.id} (${job.name || 'unnamed'}): ${job.emails.length} addresses`)
    const mxCache = new Map()
    const groups = new Map()
    const record = (email, r) => {
      if (!active()) return
      try { append(job.id, { result: r }) }
      catch (err) { throw Object.assign(err, { persist: true }) }
      job.results[email] = r
    }
    for (const email of job.emails) {
      if (!active()) return
      if (job.results[email]) continue
      const p = await plan(email, mxCache)
      if (p.done) record(email, p.done)
      else {
        const list = groups.get(p.mxHost) || []
        list.push(email)
        groups.set(p.mxHost, list)
      }
    }
    if (!active()) return
    const catchAllDomains = new Map()
    for (const [mxHost, emails] of groups) {
      job.mx = mxHost
      emails.sort()
      await probeGroup(mxHost, emails, record, { catchAllDomains, active })
      if (!active()) return
    }
    job.status = 'completed'
    saveJob(job)
    log(`Job ${job.id} completed`)
  }

  // Independent planning and journals, one existing FIFO lease for all SMTP work.
  // Keep ownership until a paused runner unwinds, even on an immediate resume.
  const running = new Set()
  let started = false
  async function workLoop() {
    if (started) return
    started = true
    while (!stopped) {
      for (const next of jobs.values()) {
        if (running.size >= 3) break
        if (running.has(next) || !['waiting', 'running'].includes(next.status)) continue
        running.add(next)
        void runJob(next).catch(err => {
          if (next.status !== 'running') return
          next.status = 'failed'
          next.error = err.message
          saveJob(next)
          log('Job ' + next.id + ' failed:', err)
        }).catch(err => log('Could not persist failure:', err.message)).finally(() => {
          running.delete(next)
          wake?.()
        })
      }
      await new Promise(resolve => { wake = resolve })
      wake = null
    }
  }

  return {
    verifyOne,
    createJob: (emails, name) => jobView(createJob(emails, name), false),
    control(id, action) {
      const job = jobs.get(id)
      if (!job) return null
      const states = { pause: 'paused', resume: 'waiting', cancel: 'cancelled' }
      if (!Object.hasOwn(states, action)) throw Object.assign(new Error('Invalid action'), { status: 400 })
      if (job.status === states[action]) return jobView(job, false)
      if (!['waiting', 'running', 'paused'].includes(job.status) || (action === 'resume' && job.status !== 'paused')) {
        throw Object.assign(new Error('Job state has changed'), { status: 409 })
      }
      const status = states[action]
      saveJob({ id, status, error: null })
      job.status = status
      wake?.()
      return jobView(job, false)
    },
    snapshot(id, offset) {
      const job = jobs.get(id)
      if (!job) return null
      const results = Object.values(job.results)
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > results.length) {
        throw Object.assign(new Error('Invalid result offset'), { status: 400 })
      }
      // Results are appended in journal order. Summary requests never include addresses.
      return { id, offset, results: results.slice(offset, offset + 1000) }
    },
    getJob: (id, withResults = true) => {
      const job = jobs.get(id)
      return job ? jobView(job, withResults) : null
    },
    health: () => ({
      ok: true,
      version: VERSION,
      helo: config.helo,
      probeMx: config.probeMxSuffixes,
      jobs: {
        waiting: [...jobs.values()].filter((j) => j.status === 'waiting').length,
        running: [...jobs.values()].filter((j) => j.status === 'running').length,
      },
    }),
    start: () => workLoop(),
    stop: () => {
      stopped = true
      for (const host of idle.keys()) borrow(host)?.conn.close()
      wake?.()
    },
  }
}

// ---------------------------------------------------------------- HTTP

const MAX_BODY_BYTES = 16 * 1024 * 1024

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      try {
        const encoding = req.headers['content-encoding'] || 'identity'
        if (!['identity', 'gzip'].includes(encoding)) throw Object.assign(new Error('Unsupported encoding'), { status: 415 })
        const raw = Buffer.concat(chunks)
        const json = encoding === 'gzip' ? gunzipSync(raw, { maxOutputLength: MAX_BODY_BYTES }) : raw
        resolve(json.length ? JSON.parse(json.toString('utf8')) : {})
      } catch (err) {
        if (err.status) return reject(err)
        if (err.code === 'ERR_BUFFER_TOO_LARGE') return reject(Object.assign(new Error('Request body too large'), { status: 413 }))
        reject(Object.assign(new Error('Body is not JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function tokenMatches(header, token) {
  if (!token || !/^Bearer\s+/i.test(header || '')) return false
  const given = Buffer.from(String(header || '').replace(/^Bearer\s+/i, ''))
  const want = Buffer.from(token)
  return given.length === want.length && timingSafeEqual(given, want)
}

export function createServer(checker, config) {
  return http.createServer(async (req, res) => {
    const send = (status, body) => {
      const json = JSON.stringify(body)
      const compress = json.length > 32768 && req.headers['accept-encoding']?.split(',').some(v => v.trim() === 'gzip')
      res.writeHead(status, { 'Content-Type': 'application/json', Vary: 'Accept-Encoding',
        ...(compress ? { 'Content-Encoding': 'gzip' } : {}) })
      res.end(compress ? gzipSync(json) : json)
    }
    if (!tokenMatches(req.headers.authorization, config.token)) return send(401, { error: 'Unauthorized' })
    try {
      const url = new URL(req.url, 'http://checker')
      if (req.method === 'GET' && url.pathname === '/health') return send(200, checker.health())
      if (req.method === 'POST' && url.pathname === '/verify') {
        const body = await readBody(req)
        const r = await checker.verifyOne(body.email)
        // No clear answer because the server deferred us: let the caller retry.
        if (r.verdict === 'unknown' && /^smtp_(4\d\d|error)$/.test(r.providerStatus)) return send(503, { error: r.reason, result: r })
        return send(200, r)
      }
      if (req.method === 'POST' && url.pathname === '/jobs') {
        const body = await readBody(req)
        if (!Array.isArray(body.emails) || body.emails.length === 0) return send(400, { error: 'emails[] required' })
        return send(201, checker.createJob(body.emails, body.name))
      }
      const action = url.pathname.match(/^\/jobs\/([0-9a-f-]{36})\/(pause|resume|cancel)$/)
      if (req.method === 'POST' && action) {
        const view = checker.control(action[1], action[2])
        return view ? send(200, view) : send(404, { error: 'Job not found' })
      }
      const m = url.pathname.match(/^\/jobs\/([0-9a-f-]{36})$/)
      if (req.method === 'GET' && m) {
        if (url.searchParams.has('offset')) {
          const page = checker.snapshot(m[1], Number(url.searchParams.get('offset')))
          return page ? send(200, page) : send(404, { error: 'Job not found' })
        }
        const job = checker.getJob(m[1], !url.searchParams.has('summary'))
        return job ? send(200, job) : send(404, { error: 'Job not found' })
      }
      return send(404, { error: 'Not found' })
    } catch (err) {
      return send(err.status || 500, { error: err.message })
    }
  })
}

// ---------------------------------------------------------------- main

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  loadDotEnv(path.join(HERE, '.env'))
  const config = loadConfig()
  if (config.token.length < 24) {
    console.error('Set CHECKER_TOKEN (24+ characters) in tools/mailbox-checker/.env')
    process.exit(1)
  }
  const checker = createChecker(config)
  const server = createServer(checker, config)
  const listen = () => server.listen(config.port, config.host)
  server.once('listening', () => {
    checker.start()
    console.log(`Mailbox checker ${VERSION} on http://${config.host}:${config.port} (probing MX: ${config.probeMxSuffixes.join(', ')})`)
  })
  server.on('error', (err) => {
    // At sign-in Tailscale may not have its IP yet: wait for it.
    if (err.code === 'EADDRNOTAVAIL') {
      console.log(`${config.host} not available yet; retrying in 15s`)
      setTimeout(listen, 15_000)
    } else {
      console.error('Server error:', err)
      process.exit(1)
    }
  })
  listen()
  const shutdown = () => {
    checker.stop()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
