import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'

const jobs = JSON.parse(readFileSync(new URL('./jobs.json', import.meta.url), 'utf8'))
const retryDelays = [5000, 15000, 45000]
const maxResponseBytes = 8 * 1024 * 1024

// Slow sends can take hours. Avoid a generic five-minute HTTP client timeout
// that abandons the request while the web process continues working.
function post(id, secret, slot) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port: 3100, method: 'POST', path: '/api/cron/' + id,
      agent: false, signal: AbortSignal.timeout(id === 'resume-blasts' ? 14_400_000 : 1_800_000),
      headers: { Authorization: 'Bearer ' + secret, 'Idempotency-Key': id + '-' + slot },
    }, response => {
      // Never follow redirects or echo server messages, addresses or headers.
      const status = response.statusCode
      if (status !== 200) {
        response.resume()
        resolve({ status })
        return
      }
      const chunks = []
      let bytes = 0
      response.on('error', reject)
      response.on('data', chunk => {
        bytes += chunk.length
        if (bytes > maxResponseBytes) response.destroy(new Error('Oversized response'))
        else chunks.push(chunk)
      })
      response.on('end', () => {
        try { resolve({ status, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }) }
        catch { resolve({ status }) }
      })
    })
    // A dropped SYN must not look like a healthy worker for the full job timeout.
    req.once('socket', socket => {
      if (!socket.connecting) return
      const timer = setTimeout(() => req.destroy(new Error('Connection timed out')), 10_000)
      socket.once('connect', () => clearTimeout(timer))
      socket.once('close', () => clearTimeout(timer))
    })
    req.on('error', reject)
    req.end()
  })
}

// Several legacy handlers return 200 even when some individual actions fail.
// Use only fixed descriptions and numeric counters in the journal + status file.
function classify(id, { status, body }) {
  const fail = detail => ({ state: 'failed', detail })
  if (status !== 200) return fail('HTTP ' + status + '. Check the dashboard service log.')
  if (!body || body.ok === false || body.error) return fail('The job did not return a successful result.')
  switch (id) {
    case 'process-bounces':
      if (!Array.isArray(body.errors) || !body.replies) break
      if (body.errors.length || body.replies.error || body.replies.errors?.length) {
        const errors = [...body.errors, ...(Array.isArray(body.replies.errors) ? body.replies.errors : [])]
        if (errors.some(e => /certificate|self.signed|unable to verify/i.test(e?.message)))
          return fail('IMAP certificate verification failed. Check the scanner certificate and server name.')
        return fail('Some mailboxes could not be scanned. Check the bounce and reply logs.')
      }
      return { state: 'ok', detail: 'Mailbox scans completed.' }
    case 'bounce-guard':
      if (!Array.isArray(body.evaluations)) break
      if (body.evaluations.some(row => row.actionTaken === 'pause_failed'))
        return fail('A campaign could not be paused. Review running campaigns immediately.')
      return { state: 'ok', detail: body.evaluations.length + ' campaigns checked.' }
    case 'inbox-placement-scan':
      if (!body.ok || !Array.isArray(body.probesSent)) break
      if (body.seedAccountsCount === 0) return { state: 'idle', detail: 'No active seed accounts configured.' }
      if (!body.checked || !Array.isArray(body.domainProbes)) break
      if (body.checked.loginFailures?.length || [...body.domainProbes, ...body.probesSent].some(row => row.failed))
        return fail('One or more seed logins or placement tests failed.')
      return { state: 'ok', detail: 'Placement scan completed.' }
    case 'resume-blasts':
      if (!body.ok || !Array.isArray(body.results)) break
      if (body.results.some(row => row.failed)) return fail('Delivery failures recorded. Review campaign activity.')
      return body.results.length
        ? { state: 'ok', detail: body.results.length + ' campaigns processed.' }
        : { state: 'idle', detail: 'No stalled campaigns.' }
    case 'warmup-advance':
      if (!body.ok || !Array.isArray(body.domains)) break
      if (body.domains.some(row => row.action === 'error')) return fail('Some domain limits could not be updated.')
      return { state: 'ok', detail: 'Daily limits checked.' }
    case 'reconcile-verifications':
      if (body.ok === true && !body.failed && !body.errors?.length) return { state: 'ok', detail: 'Verification queue checked.' }
      return fail('Verification results could not be synchronized. Check the verification queue.')
  }
  return fail('Unexpected response. Check the dashboard service log.')
}

function journal(event) {
  const message = JSON.stringify(event)
  if (event.state === 'failed') console.error('<3>' + message)
  else console.log(message)
}

// systemd holds the per-job flock through this entire function. Claim the UTC
// schedule slot before the first POST so restarting a unit cannot replay work.
export async function runJob(id, {
  secret, dir, now = Date.now, send = post, sleep = wait, log = journal,
}) {
  const job = jobs.find(item => item.id === id)
  if (!job) throw new Error('Unknown job')
  const file = join(dir, id + '.json')
  const started = now()
  const slot = Math.floor((started / 60000 - (job.offsetMinutes || 0)) / job.minutes)
  const iso = () => new Date(now()).toISOString()
  let previous
  try {
    previous = JSON.parse(readFileSync(file, 'utf8'))
    if (previous?.id !== id || !Number.isSafeInteger(previous.slot)) throw new Error('Invalid job state')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error // State loss must never mean "go ahead and replay".
  }
  if (previous && previous.slot >= slot) {
    log({ id, slot, state: 'duplicate', previous: previous.state })
    return previous.state === 'ok' || previous.state === 'idle'
  }

  let attempts = 0
  let lastFailure = previous?.lastFailure ?? null
  const record = (state, detail, emit = true) => {
    const updatedAt = iso()
    if (state === 'failed') lastFailure = { at: updatedAt, detail }
    const event = { id, slot, state, attempts, detail, startedAt: new Date(started).toISOString(), updatedAt, lastFailure }
    writeFileSync(file + '.tmp', JSON.stringify(event), { mode: 0o600, flush: true })
    renameSync(file + '.tmp', file)
    if (emit) log(event)
    return state === 'ok' || state === 'idle'
  }

  if (!secret) return record('failed', 'The runner credential is missing.')
  while (true) {
    attempts++
    record('running', 'Waiting for the dashboard to finish.')
    const beat = setInterval(() => {
      try { record('running', 'Waiting for the dashboard to finish.', false) }
      catch { log({ id, slot, state: 'failed', detail: 'Cannot persist progress. Still holding the job lock.' }) }
    }, 60_000)
    let outcome
    try {
      outcome = classify(id, await send(id, secret, slot))
    } catch (error) {
      // Only a refused TCP connection proves this request never reached the
      // handler. A timeout, reset, HTTP error or malformed body may follow work.
      if (error.code !== 'ECONNREFUSED') {
        return record('failed', 'Outcome uncertain. Inspect the dashboard log before retrying.')
      }
    } finally {
      clearInterval(beat)
    }
    if (outcome) return record(outcome.state, outcome.detail)
    const delay = retryDelays[attempts - 1]
    if (!delay) return record('failed', 'Dashboard unreachable after four attempts.')
    record('retrying', 'Connection refused. Trying again in ' + delay / 1000 + ' seconds.')
    await sleep(delay)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const env = parseEnv(readFileSync('.env.local', 'utf8'))
    const secret = env.CRON_SECRET?.trim() || env.CRON_API_KEY?.trim()
    if (process.argv[2] === '--check') {
      if (!secret || jobs.length !== 6) throw new Error('Invalid configuration')
    } else {
      const ok = await runJob(process.argv[2], { dir: '/var/lib/conduit-runner', secret })
      if (!ok) process.exitCode = 1
    }
  } catch {
    journal({ state: 'failed', detail: 'Runner configuration or state unavailable. No retry scheduled.' })
    process.exitCode = 1
  }
}
