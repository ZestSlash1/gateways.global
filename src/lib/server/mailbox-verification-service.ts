import 'server-only'
import { resultCounts, isFreshCheck, normalizeEmail, type MailboxCheck } from '@/lib/mailbox-verdict'
import { getMailboxVerifier, BULK_TASK_MAX_EMAILS, type MailboxVerifierProvider } from '@/lib/server/mailbox-verifier'
import { hashEmailSet, type VerificationJob, type VerificationStore } from '@/lib/server/mailbox-verification-store'

/**
 * List verification flow used by POST/GET /api/leads/verify:
 *   1. start: cached verdicts come back at once; everything else goes to the
 *      provider as bulk task(s) of up to 50k, recorded as jobs.
 *   2. poll each job until it completes; results are written to the cache.
 *   3. start again with the same list: now every address has a verdict.
 * A browser refresh mid-way finds the running job by the list's hash
 * instead of checking the same addresses twice.
 */

/** Short lists are checked inline instead of as a background job. */
export const SINGLE_CHECK_LIMIT = 10
// The checker paces SMTP probes itself (about one a second); more parallel
// requests would only open more connections to the same mail server.
const SINGLE_CHECK_CONCURRENCY = 2

export interface JobSummary {
  id: string
  label: string | null
  status: VerificationJob['status']
  total: number
  checked: number
  error: string | null
}

export interface StartVerificationResult {
  configured: boolean
  provider: string | null
  /** Fresh verdicts for addresses in the request. */
  verdicts: MailboxCheck[]
  /** Jobs still verifying the rest. */
  jobs: JobSummary[]
  /** Addresses with no verdict in this response. */
  pending: number
  excluded: { email: string; source: string }[]
  errors: string[]
}

interface Deps {
  store: VerificationStore
  provider: MailboxVerifierProvider | null
  now?: number
}

export const summarizeJob = (job: VerificationJob): JobSummary => ({
  id: job.id,
  label: job.label,
  status: job.status,
  total: job.total,
  checked: job.checked,
  error: job.error,
})

export function uniqueEmails(emails: unknown[]): string[] {
  const out = new Set<string>()
  for (const e of emails) {
    const clean = normalizeEmail(e)
    if (/^[^<>\s@\x00-\x1f]+@[a-z0-9.-]+$/i.test(clean) && clean.length <= 254) out.add(clean)
  }
  return Array.from(out)
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export async function startListVerification(
  rawEmails: unknown[],
  label: string | undefined,
  { store, provider, now = Date.now() }: Deps,
  { lookupOnly = false, retryUnknown = false }: { lookupOnly?: boolean; retryUnknown?: boolean } = {}
): Promise<StartVerificationResult> {
  const emails = uniqueEmails(rawEmails)
  const [cached, history] = await Promise.all([store.lookup(emails), store.history?.(emails)])
  const excluded: StartVerificationResult['excluded'] = []
  const verdicts: MailboxCheck[] = []
  const remaining: string[] = []
  for (const email of emails) {
    const hit = cached.get(email)
    const source = history?.get(email)
    // A free provider's unknown is not a result from the paid provider.
    // Keep paid unknowns cached unless the operator explicitly retries them.
    const revisitUnknown = !lookupOnly && hit?.verdict === 'unknown' &&
      (retryUnknown || (provider?.name === 'zerobounce' && hit.provider !== provider.name))
    // A reply, suppression or bounce excludes an address outright. An existing
    // active lead ('lead' source) is NOT itself proof of deliverability, but it
    // must still be checkable: it falls through to a fresh verdict or the
    // provider, so a list of contacts already in the CRM can be verified and
    // sent to instead of being silently skipped forever.
    if (source && source !== 'lead') excluded.push({ email, source })
    else if (hit && isFreshCheck(hit, now) && !revisitUnknown) verdicts.push(hit)
    else remaining.push(email)
  }

  const result: StartVerificationResult = {
    configured: Boolean(provider),
    provider: provider?.name ?? null,
    verdicts,
    excluded,
    jobs: [],
    pending: remaining.length,
    errors: [],
  }
  if (remaining.length === 0 || !provider || lookupOnly) return result

  // Reopening an in-progress list after partial imports must not start a smaller duplicate.
  if (provider.snapshot && emails.length <= BULK_TASK_MAX_EMAILS) {
    const existing = await store.findOpenJob(hashEmailSet(emails))
    if (existing) {
      result.jobs.push(summarizeJob(existing))
      return result
    }
  }

  if (remaining.length <= SINGLE_CHECK_LIMIT && provider.name !== 'zerobounce') {
    const checks = await mapLimit(remaining, SINGLE_CHECK_CONCURRENCY, async (email) => {
      try {
        return await provider.verifyOne(email)
      } catch (err) {
        result.errors.push(`${email}: ${err instanceof Error ? err.message : String(err)}`)
        return null
      }
    })
    const done = checks.filter((c): c is MailboxCheck => c !== null)
    if (done.length > 0) await store.save(done)
    result.verdicts.push(...done)
    result.pending = remaining.length - done.length
    return result
  }

  // Sorted so the same list always splits into the same chunks (and hashes).
  remaining.sort()
  for (let i = 0; i < remaining.length; i += BULK_TASK_MAX_EMAILS) {
    const chunk = remaining.slice(i, i + BULK_TASK_MAX_EMAILS)
    const emailHash = hashEmailSet(chunk)
    const open = await store.findOpenJob(emailHash)
    if (open) {
      result.jobs.push(summarizeJob(open))
      continue
    }
    // The partial unique index serializes concurrent uploads before any external work.
    const job = await store.createJob({
      provider: provider.name,
      providerTaskId: '',
      label: label?.slice(0, 120) || null,
      emailHash,
      emails: chunk,
      total: chunk.length,
    }).catch(async err => {
      const concurrent = await store.findOpenJob(emailHash)
      if (!concurrent) throw err
      result.jobs.push(summarizeJob(concurrent))
      return null
    })
    if (!job) continue
    try {
      const task = await provider.createBulkTask(chunk, label)
      await store.updateJob(job.id, { providerTaskId: task.taskId, status: 'running' }, job.status)
      result.jobs.push({ ...summarizeJob(job), status: 'running' })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Provider submission failed'
      const ambiguous = provider.name === 'zerobounce'
      await store.updateJob(job.id, { status: ambiguous ? 'submitting' : 'failed',
        error: ambiguous ? 'Confirm submission with ZeroBounce before retrying.' : message }, job.status)
      throw err
    }
  }
  return result
}

/** Checks a job with the provider; on completion, caches every address's verdict. */
const polling = new Map<string, Promise<JobSummary | null>>()

export function pollVerificationJob(jobId: string, deps: Deps) {
  let poll = polling.get(jobId)
  if (!poll) {
    poll = reconcile(jobId, deps).finally(() => polling.delete(jobId))
    polling.set(jobId, poll)
  }
  return poll
}

async function reconcile(jobId: string, { store, provider }: Deps): Promise<JobSummary | null> {
  const job = await store.getJob(jobId)
  if (!job) return null
  if (job.status !== 'running' && job.status !== 'paused') return summarizeJob(job)
  if (provider?.name !== job.provider) provider = getMailboxVerifier(job.provider)
  if (!provider || provider.name !== job.provider) {
    return { ...summarizeJob(job), error: `Verifier "${job.provider}" is not configured` }
  }

  const task = await provider.getBulkTask(job.providerTaskId, job.total)
  if (task.total !== job.total || !Number.isSafeInteger(task.checked) || task.checked < 0 || task.checked > job.total) {
    throw new Error('Provider reported inconsistent progress')
  }
  if (task.state === 'completed') {
    const byEmail = new Map((task.results || []).map((c) => [c.email, c]))
    const checkedAt = new Date().toISOString()
    // Addresses the provider dropped (rejected, de-duplicated oddly) still get
    // an answer, so the list doesn't keep waiting on them.
    const all = job.emails.map(
      (email): MailboxCheck =>
        byEmail.get(email) ?? {
          email,
          verdict: 'unknown',
          providerStatus: 'missing',
          reason: 'The verifier returned no result for this address',
          provider: job.provider,
          isCatchAll: false,
          isDisposable: false,
          isRoleAccount: false,
          checkedAt,
        }
    )
    const telemetry = resultCounts(all.filter(c => c.providerStatus !== 'dns_error' && c.providerStatus !== 'missing'))
    await store.save(all)
    const gap = all.filter(c => c.providerStatus === 'dns_error' || c.providerStatus === 'missing').length
    const patch = { status: 'completed' as const, checked: job.total - gap, telemetry,
      error: gap ? gap.toLocaleString() + ' checks returned no usable result. Retry unresolved addresses.' : null }
    await store.updateJob(job.id, patch, job.status)
    return { ...summarizeJob(job), ...patch }
  }
  if (task.state === 'failed' || task.state === 'cancelled') {
    const requested = new Set(job.emails)
    const partial = (task.results || []).filter(c => requested.has(c.email))
    if (partial.length) await store.save(partial)
    const error = task.state === 'failed' ? 'Verifier task ended as "' + task.providerState + '"' : null
    const patch = { status: task.state, checked: partial.length, telemetry: resultCounts(partial), error }
    await store.updateJob(job.id, patch, job.status)
    return { ...summarizeJob(job), ...patch }
  }
  const status = task.state === 'paused' ? 'paused' : 'running'
  const checked = Math.max(job.checked, task.checked)
  let imported = job.telemetry?.imported ?? 0
  if (provider.snapshot && task.telemetry && checked > imported &&
      (checked - imported >= 100 || !imported || status === 'paused')) {
    const page = await provider.snapshot(job.providerTaskId, imported)
    const requested = new Set(job.emails)
    if (!page.length || imported + page.length > job.total || page.some(c => !requested.has(c.email)) || new Set(page.map(c => c.email)).size !== page.length) {
      throw new Error('Partial results do not match the original list')
    }
    await store.save(page)
    imported += page.length
  }
  const telemetry = task.telemetry && { ...task.telemetry, imported }
  await store.updateJob(job.id, { status, checked, telemetry, error: null }, job.status)
  return { ...summarizeJob(job), status, checked, error: null }
}
