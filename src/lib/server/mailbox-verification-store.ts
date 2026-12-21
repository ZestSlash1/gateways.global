import 'server-only'
import { chunks, allRows } from '@/lib/postgrest'
import type { VerificationTelemetry } from '@/lib/mailbox-verdict'
import { createHash } from 'node:crypto'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import type { MailboxCheck, MailboxVerdict } from '@/lib/mailbox-verdict'

/**
 * Supabase-backed cache of mailbox verdicts (table email_verifications) and
 * of bulk verification jobs (email_verification_jobs). Each address is paid
 * for once; the Validator, list audits and the send-time gate all read the
 * same verdict. See supabase/migrations/20261214_mailbox_verifications.sql.
 */

export interface VerificationJob {
  id: string
  provider: string
  providerTaskId: string
  label: string | null
  emailHash: string
  emails: string[]
  status: 'submitting' | 'running' | 'paused' | 'cancelled' | 'completed' | 'failed'
  telemetry?: VerificationTelemetry
  updatedAt?: string
  total: number
  checked: number
  error: string | null
  createdAt: string
}

export interface VerificationStore {
  history?(emails: string[]): Promise<Map<string, string>>
  lookup(emails: string[]): Promise<Map<string, MailboxCheck>>
  save(checks: MailboxCheck[]): Promise<void>
  findOpenJob(emailHash: string): Promise<VerificationJob | null>
  createJob(job: Omit<VerificationJob, 'id' | 'status' | 'checked' | 'error' | 'createdAt'>): Promise<VerificationJob>
  getJob(id: string): Promise<VerificationJob | null>
  updateJob(id: string, patch: Partial<Pick<VerificationJob, 'status' | 'checked' | 'error' | 'providerTaskId' | 'telemetry'>>, expected?: VerificationJob['status']): Promise<void>
}

/** Stable id for a set of addresses, so a refresh reuses the running job. */
export function hashEmailSet(emails: string[]): string {
  return createHash('sha256').update([...emails].sort().join('\n')).digest('hex')
}

interface CheckRow {
  email: string
  verdict: MailboxVerdict
  provider_status: string
  reason: string
  provider: string
  is_catch_all: boolean
  is_disposable: boolean
  is_role_account: boolean
  checked_at: string
}

interface JobRow {
  id: string
  provider: string
  provider_task_id: string
  label: string | null
  email_hash: string
  emails: string[]
  status: VerificationJob['status']
  total: number
  checked: number
  error: string | null
  updated_at: string
  telemetry?: VerificationTelemetry
  created_at: string
}

const toRow = (c: MailboxCheck): CheckRow => ({
  email: c.email,
  verdict: c.verdict,
  provider_status: c.providerStatus,
  reason: c.reason,
  provider: c.provider,
  is_catch_all: c.isCatchAll,
  is_disposable: c.isDisposable,
  is_role_account: c.isRoleAccount,
  checked_at: c.checkedAt,
})

const fromRow = (r: CheckRow): MailboxCheck => ({
  email: r.email,
  verdict: r.verdict,
  providerStatus: r.provider_status,
  reason: r.reason,
  provider: r.provider,
  isCatchAll: r.is_catch_all,
  isDisposable: r.is_disposable,
  isRoleAccount: r.is_role_account,
  checkedAt: r.checked_at,
})

const jobFromRow = (r: JobRow): VerificationJob => ({
  id: r.id,
  provider: r.provider,
  providerTaskId: r.provider_task_id,
  label: r.label,
  emailHash: r.email_hash,
  emails: r.emails || [],
  status: r.status,
  total: r.total,
  checked: r.checked,
  error: r.error,
  createdAt: r.created_at,
  telemetry: r.telemetry,
  updatedAt: r.updated_at,
})

function db() {
  const client = getSupabaseAdminClient()
  if (!client) throw new Error('Supabase service credentials are not configured')
  return client
}

// Bound independent read requests and keep each POST below the gateway's row cap.
async function readBatches(emails: string[], read: (batch: string[]) => Promise<void>) {
  const batches = chunks(emails)
  async function worker() {
    for (let batch = batches.next(); !batch.done; batch = batches.next()) await read(batch.value)
  }
  await Promise.all([worker(), worker(), worker()])
}

export const supabaseVerificationStore: VerificationStore = {
  async history(emails) {
    const history = new Map<string, string>()
    await readBatches(emails, async batch => {
      const { data, error } = await db().rpc('verification_history', { p_emails: batch })
      if (error) throw new Error('History and suppression checks unavailable')
      for (const row of data || []) history.set(row.email, row.source)
    })
    return history
  },

  async lookup(emails) {
    const found = new Map<string, MailboxCheck>()
    await readBatches(emails, async chunk => {
      // POST at most 1,000 unique keys. Each key can return at most one row.
      const { data, error } = await db().rpc('lookup_email_verifications', { p_emails: chunk })
      if (error) throw new Error(`Verification cache lookup failed: ${error.message}`)
      for (const row of (data || []) as CheckRow[]) found.set(row.email, fromRow(row))
    })
    return found
  },

  async save(checks) {
    const cacheable = checks.filter((c) => c.providerStatus !== 'dns_error')
    for (const batch of chunks(cacheable)) {
      const { error } = await db().rpc('save_verification_results', { p_rows: batch.map(toRow) })
      if (error) throw new Error(`Saving verification results failed: ${error.message}`)
    }
  },

  async findOpenJob(emailHash) {
    const { data, error } = await db()
      .from('email_verification_jobs')
      .select('*')
      .eq('email_hash', emailHash)
      .in('status', ['submitting', 'running', 'paused'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error(`Verification job lookup failed: ${error.message}`)
    return data ? jobFromRow(data as JobRow) : null
  },

  async createJob(job) {
    const { data, error } = await db()
      .from('email_verification_jobs')
      .insert({
        status: job.providerTaskId ? 'running' : 'submitting',
        provider: job.provider,
        provider_task_id: job.providerTaskId,
        label: job.label,
        email_hash: job.emailHash,
        emails: job.emails,
        total: job.total,
      })
      .select('*')
      .single()
    if (error || !data) throw new Error(`Recording the verification job failed: ${error?.message}`)
    return jobFromRow(data as JobRow)
  },

  async getJob(id) {
    const { data, error } = await db().from('email_verification_jobs').select('*').eq('id', id).maybeSingle()
    if (error) throw new Error(`Verification job lookup failed: ${error.message}`)
    return data ? jobFromRow(data as JobRow) : null
  },

  async updateJob(id, patch, expected) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (patch.providerTaskId) update.provider_task_id = patch.providerTaskId
    if (patch.telemetry) update.telemetry = patch.telemetry
    if (patch.status) update.status = patch.status
    if (patch.checked !== undefined) update.checked = patch.checked
    if (patch.error !== undefined) update.error = patch.error
    if (patch.status === 'completed') update.completed_at = new Date().toISOString()
    let query = db().from('email_verification_jobs').update(update).eq('id', id)
    if (expected) query = query.eq('status', expected)
    const { error, data } = await query.select('id').maybeSingle()
    if (!error && !data) throw new Error('Job changed while syncing. Refresh the queue.')
    if (error) throw new Error(`Updating the verification job failed: ${error.message}`)
  },
}

const jobFields = 'id,label,status,total,checked,error,provider,created_at,updated_at,telemetry'

export async function listVerificationJobs(activeOnly = false) {
  const active = await allRows(db().from('email_verification_jobs').select(jobFields)
    .in('status', ['running', 'paused', 'submitting']).order('created_at', { ascending: false }))
  if (active.error) throw new Error('Cannot read active verification jobs')
  const jobs = [...active.data]
  if (!activeOnly) {
    const recent = await db().from('email_verification_jobs').select(jobFields)
      .in('status', ['failed', 'completed', 'cancelled']).order('updated_at', { ascending: false }).limit(12)
    if (recent.error) throw new Error('Cannot read verification history')
    jobs.push(...recent.data)
  }
  return jobs.map(({ created_at, updated_at, ...job }) => ({ ...job, createdAt: created_at, updatedAt: updated_at }))
}
