import 'server-only'
import { isFreshCheck, normalizeEmail, type MailboxCheck } from '@/lib/mailbox-verdict'
import { BULK_TASK_MAX_EMAILS, type MailboxVerifierProvider } from '@/lib/server/mailbox-verifier'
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
    if (clean.includes('@')) out.add(clean)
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
  { lookupOnly = false }: { lookupOnly?: boolean } = {}
): Promise<StartVerificationResult> {
  const emails = uniqueEmails(rawEmails)
  const cached = await store.lookup(emails)
  const verdicts: MailboxCheck[] = []
  const remaining: string[] = []
  for (const email of emails) {
    const hit = cached.get(email)
    if (hit && isFreshCheck(hit, now)) verdicts.push(hit)
    else remaining.push(email)
  }

  const result: StartVerificationResult = {
    configured: Boolean(provider),
    provider: provider?.name ?? null,
    verdicts,
    jobs: [],
    pending: remaining.length,
    errors: [],
  }
  if (remaining.length === 0 || !provider || lookupOnly) return result

  if (remaining.length <= SINGLE_CHECK_LIMIT) {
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
    const task = await provider.createBulkTask(chunk, label)
    const job = await store.createJob({
      provider: provider.name,
      providerTaskId: task.taskId,
      label: label?.slice(0, 120) || null,
      emailHash,
      emails: chunk,
      total: chunk.length,
    })
    result.jobs.push(summarizeJob(job))
  }
  return result
}

/** Checks a job with the provider; on completion, caches every address's verdict. */
export async function pollVerificationJob(jobId: string, { store, provider }: Deps): Promise<JobSummary | null> {
  const job = await store.getJob(jobId)
  if (!job) return null
  if (job.status !== 'running') return summarizeJob(job)
  if (!provider || provider.name !== job.provider) {
    return { ...summarizeJob(job), error: `Verifier "${job.provider}" is not configured` }
  }

  const task = await provider.getBulkTask(job.providerTaskId)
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
    await store.save(all)
    await store.updateJob(job.id, { status: 'completed', checked: job.total, error: null })
    return { ...summarizeJob(job), status: 'completed', checked: job.total, error: null }
  }
  if (task.state === 'failed') {
    const error = `Verifier task ended as "${task.providerState}"`
    await store.updateJob(job.id, { status: 'failed', error })
    return { ...summarizeJob(job), status: 'failed', error }
  }
  const checked = Math.min(task.checked, job.total)
  if (checked !== job.checked) await store.updateJob(job.id, { checked })
  return { ...summarizeJob(job), checked }
}
