import 'server-only'
import { gzipSync } from 'node:zlib'
import { createZeroBounceProvider } from './zerobounce'
import type { VerificationTelemetry } from '../mailbox-verdict'
import { normalizeEmail, type MailboxCheck, type MailboxVerdict } from '@/lib/mailbox-verdict'

/**
 * Mailbox verification through the free, self-hosted SMTP checker
 * (tools/mailbox-checker/checker.mjs), which runs on a machine that can
 * reach mail servers on port 25 and is reached from here over Tailscale.
 *
 * Why not from this server: the dashboard host (Oracle Cloud) has outbound
 * port 25 blocked. Why it can't cover everything: Yahoo/AOL-hosted mail
 * (yahoo, aol, att, sbcglobal, bellsouth, verizon ...) accepts every
 * address during SMTP, and other ISPs refuse home IPs, so the checker only
 * probes Google-hosted mail and returns "unknown" (with the reason) for the
 * rest. Those addresses stay unverified; nothing guesses them valid.
 *
 * Configure with MAILBOX_CHECKER_URL (e.g. http://100.97.72.115:8790) and
 * MAILBOX_CHECKER_TOKEN (same value as CHECKER_TOKEN on the checker).
 */

/** Jobs are submitted in chunks of at most this many addresses. */
export const BULK_TASK_MAX_EMAILS = 50_000
const SINGLE_TIMEOUT_MS = 60_000
const REQUEST_TIMEOUT_MS = 60_000

export class VerifierError extends Error {
  constructor(message: string, readonly retryable = true) {
    super(message)
    this.name = 'VerifierError'
  }
}

export interface BulkTaskStatus {
  taskId: string
  state: 'waiting' | 'running' | 'completed' | 'failed' | 'paused' | 'cancelled'
  telemetry?: VerificationTelemetry
  providerState: string
  total: number
  checked: number
  /** Present once state is 'completed'. */
  results?: MailboxCheck[]
}

export interface VerifierStatus {
  online: boolean
  /** Short human summary, e.g. "checks Google-hosted mail". */
  detail: string
}

export interface MailboxVerifierProvider {
  readonly name: string
  verifyOne(email: string): Promise<MailboxCheck>
  createBulkTask(emails: string[], label?: string): Promise<{ taskId: string; submitted: number }>
  getBulkTask(taskId: string, total?: number): Promise<BulkTaskStatus>
  snapshot?(taskId: string, offset: number): Promise<MailboxCheck[]>
  control?(taskId: string, action: 'pause' | 'resume' | 'cancel'): Promise<void>
  getStatus(): Promise<VerifierStatus>
}

type FetchFn = typeof fetch

const VERDICTS: MailboxVerdict[] = ['deliverable', 'undeliverable', 'risky', 'unknown']

/** Accepts a checker result, keeping only known fields and verdicts. */
export function toMailboxCheck(raw: Record<string, unknown>, fallbackEmail = ''): MailboxCheck {
  const verdict = VERDICTS.includes(raw.verdict as MailboxVerdict) ? (raw.verdict as MailboxVerdict) : 'unknown'
  return {
    email: normalizeEmail(raw.email || fallbackEmail),
    verdict,
    providerStatus: String(raw.providerStatus || verdict),
    reason: String(raw.reason || ''),
    provider: 'smtp-checker',
    isCatchAll: raw.isCatchAll === true,
    isDisposable: raw.isDisposable === true,
    isRoleAccount: raw.isRoleAccount === true,
    checkedAt: typeof raw.checkedAt === 'string' ? raw.checkedAt : new Date().toISOString(),
  }
}

export function createSmtpCheckerProvider(baseUrl: string, token: string, fetchFn: FetchFn = fetch): MailboxVerifierProvider {
  const base = baseUrl.replace(/\/+$/, '')

  async function call(path: string, init: RequestInit & { timeoutMs?: number } = {}) {
    let res: Response
    try {
      res = await fetchFn(`${base}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
        signal: AbortSignal.timeout(init.timeoutMs ?? REQUEST_TIMEOUT_MS),
      })
    } catch (err) {
      if (path === '/jobs' && err instanceof Error && err.name === 'TimeoutError') {
        throw new VerifierError('List upload timed out before confirmation. Retry unresolved to reconnect to any active copy.')
      }
      throw new VerifierError(`Mailbox checker unreachable: ${err instanceof Error ? err.message : String(err)}`)
    }
    const body = (await res.json().catch(() => {
      if (res.ok) throw new VerifierError('Incomplete response from mailbox checker')
      return {}
    })) as Record<string, unknown>
    if (!res.ok) {
      const reason = typeof body.error === 'string' ? body.error : `HTTP ${res.status}`
      throw new VerifierError(`Mailbox checker: ${reason}`, res.status >= 500 || res.status === 429)
    }
    return body
  }

  return {
    name: 'smtp-checker',

    async verifyOne(email) {
      const clean = normalizeEmail(email)
      const body = await call('/verify', { method: 'POST', body: JSON.stringify({ email: clean }), timeoutMs: SINGLE_TIMEOUT_MS })
      return toMailboxCheck(body, clean)
    },

    async createBulkTask(emails, label) {
      if (emails.length === 0) throw new VerifierError('No addresses to verify', false)
      if (emails.length > BULK_TASK_MAX_EMAILS) throw new VerifierError(`At most ${BULK_TASK_MAX_EMAILS} addresses per job`, false)
      const json = JSON.stringify({ emails, name: label || 'Dispatch' })
      const compress = json.length > 32768
      const body = await call('/jobs', {
        method: 'POST', timeoutMs: compress ? 240_000 : REQUEST_TIMEOUT_MS,
        ...(compress ? { headers: { 'Content-Encoding': 'gzip' }, body: new Uint8Array(gzipSync(json)) } : { body: json }),
      })
      if (typeof body.id !== 'string') throw new VerifierError('Mailbox checker did not return a job id')
      return { taskId: body.id, submitted: Number(body.total ?? emails.length) }
    },

    async snapshot(taskId, offset) {
      const body = await call('/jobs/' + encodeURIComponent(taskId) + '?offset=' + offset, { timeoutMs: 60000, cache: 'no-store' })
      if (body.id !== taskId || body.offset !== offset || !Array.isArray(body.results) || body.results.length > 1000) {
        throw new VerifierError('Invalid partial result page')
      }
      return body.results.map(row => toMailboxCheck(row))
    },

    async control(taskId, action) {
      await call('/jobs/' + encodeURIComponent(taskId) + '/' + action, { method: 'POST', timeoutMs: 15000 })
    },

    async getBulkTask(taskId) {
      const path = '/jobs/' + encodeURIComponent(taskId)
      // Only the read-only summary can be replayed after a transient connection loss.
      const summary = () => call(path + '?summary=1', { timeoutMs: 12000, cache: 'no-store' })
      let body = await summary().catch(async err => {
        if (!(err instanceof VerifierError) || !err.retryable) throw err
        await new Promise(resolve => setTimeout(resolve, 750))
        return summary()
      })
      if (['completed', 'failed', 'cancelled'].includes(String(body.status)) && !Array.isArray(body.results)) {
        body = await call(path, { timeoutMs: 180000 })
      }
      const providerState = String(body.status || '')
      const state: BulkTaskStatus['state'] =
        providerState === 'paused' || providerState === 'cancelled' || providerState === 'completed' || providerState === 'running' || providerState === 'waiting' ? providerState : 'failed'
      const status: BulkTaskStatus = {
        taskId,
        state,
        providerState,
        telemetry: body.telemetry ? { ...(body.telemetry as VerificationTelemetry), waiting: state === 'waiting' } : undefined,
        total: Number(body.total ?? 0),
        checked: Number(body.checked ?? 0),
      }
      if (state === 'completed' || state === 'cancelled' || state === 'failed') {
        const raw = Array.isArray(body.results) ? (body.results as Record<string, unknown>[]) : []
        status.results = raw.map((r) => toMailboxCheck(r)).filter((c) => c.email.includes('@'))
      }
      return status
    },

    async getStatus() {
      const body = await call('/health', { timeoutMs: 10_000 })
      const mx = Array.isArray(body.probeMx) ? (body.probeMx as string[]) : []
      const jobs = body.jobs as { running?: number; waiting?: number } | undefined
      const busy = (jobs?.running ?? 0) + (jobs?.waiting ?? 0)
      const covers = mx.every((s) => /google/.test(s)) ? 'checks Google-hosted mail (Gmail, Workspace)' : `checks mail hosted at ${mx.join(', ')}`
      return { online: true, detail: busy > 0 ? `${covers}; ${busy} job(s) queued` : covers }
    },
  }
}

let providerOverride: MailboxVerifierProvider | null | undefined

/** Test seam. Pass undefined to go back to the environment's provider. */
export function setMailboxVerifierForTests(provider: MailboxVerifierProvider | null | undefined): void {
  providerOverride = provider
}

/** The configured provider, or null when no checker is set up. */
export function getMailboxVerifier(name = 'smtp-checker'): MailboxVerifierProvider | null {
  if (providerOverride !== undefined) return providerOverride
  if (name === 'zerobounce') {
    const key = process.env.ZEROBOUNCE_API_KEY?.trim()
    return key ? createZeroBounceProvider(key) : null
  }
  if (name !== 'smtp-checker') return null
  const url = process.env.MAILBOX_CHECKER_URL?.trim()
  const token = process.env.MAILBOX_CHECKER_TOKEN?.trim()
  return url && token ? createSmtpCheckerProvider(url, token) : null
}
