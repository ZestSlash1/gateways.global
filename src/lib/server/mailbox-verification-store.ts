import 'server-only'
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
  status: 'running' | 'completed' | 'failed'
  total: number
  checked: number
  error: string | null
  createdAt: string
}

export interface VerificationStore {
  lookup(emails: string[]): Promise<Map<string, MailboxCheck>>
  save(checks: MailboxCheck[]): Promise<void>
  findOpenJob(emailHash: string): Promise<VerificationJob | null>
  createJob(job: Omit<VerificationJob, 'id' | 'status' | 'checked' | 'error' | 'createdAt'>): Promise<VerificationJob>
  getJob(id: string): Promise<VerificationJob | null>
  updateJob(id: string, patch: Partial<Pick<VerificationJob, 'status' | 'checked' | 'error'>>): Promise<void>
}

const LOOKUP_CHUNK = 1000
const SAVE_CHUNK = 1000
/** An open job older than this is assumed lost and gets resubmitted. */
const OPEN_JOB_MAX_AGE_HOURS = 24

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
})

function db() {
  const client = getSupabaseAdminClient()
  if (!client) throw new Error('Supabase service credentials are not configured')
  return client
}

export const supabaseVerificationStore: VerificationStore = {
  async lookup(emails) {
    const found = new Map<string, MailboxCheck>()
    for (let i = 0; i < emails.length; i += LOOKUP_CHUNK) {
      const chunk = emails.slice(i, i + LOOKUP_CHUNK)
      // An RPC takes the list in the POST body; .in() would put 5k addresses in the URL.
      const { data, error } = await db().rpc('lookup_email_verifications', { p_emails: chunk })
      if (error) throw new Error(`Verification cache lookup failed: ${error.message}`)
      for (const row of (data || []) as CheckRow[]) found.set(row.email, fromRow(row))
    }
    return found
  },

  async save(checks) {
    const cacheable = checks.filter((c) => c.providerStatus !== 'dns_error')
    for (let i = 0; i < cacheable.length; i += SAVE_CHUNK) {
      const rows = cacheable.slice(i, i + SAVE_CHUNK).map(toRow)
      const { error } = await db().from('email_verifications').upsert(rows, { onConflict: 'email' })
      if (error) throw new Error(`Saving verification results failed: ${error.message}`)
    }
  },

  async findOpenJob(emailHash) {
    const since = new Date(Date.now() - OPEN_JOB_MAX_AGE_HOURS * 3600_000).toISOString()
    const { data, error } = await db()
      .from('email_verification_jobs')
      .select('*')
      .eq('email_hash', emailHash)
      .eq('status', 'running')
      .gte('created_at', since)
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

  async updateJob(id, patch) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (patch.status) update.status = patch.status
    if (patch.checked !== undefined) update.checked = patch.checked
    if (patch.error !== undefined) update.error = patch.error
    if (patch.status === 'completed') update.completed_at = new Date().toISOString()
    const { error } = await db().from('email_verification_jobs').update(update).eq('id', id)
    if (error) throw new Error(`Updating the verification job failed: ${error.message}`)
  },
}
