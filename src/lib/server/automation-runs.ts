import 'server-only'
import { NextResponse } from 'next/server'
import { supabase } from '../supabase'
import schedules from '../../../tools/runner/jobs.json'

export interface AutomationRunRecord {
  job_id: string
  job_name: string
  last_run_at: string
  status: string
  detail?: Record<string, unknown>
}

// Tests opt in explicitly so a developer's configured DB is never a test target.
let testRuns: Map<string, AutomationRunRecord> | undefined

// The systemd lock protects the caller. This second guard protects the
// authenticated handler on this single Next process if its caller disconnects.
const active = new Set<string>()

export async function withAutomationLock<T extends Response>(
  jobId: string,
  run: () => Promise<T>,
): Promise<T | NextResponse> {
  if (active.has(jobId)) {
    return NextResponse.json({ ok: false, error: 'Job already running' }, { status: 409 })
  }
  active.add(jobId)
  try {
    return await run()
  } finally {
    active.delete(jobId)
  }
}

/**
 * Records a durable execution heartbeat for a background job / cron task.
 * Upserts by job_id into `automation_runs`, keeping only the latest run state.
 */
export async function recordAutomationRun(
  jobId: string,
  jobName: string,
  status = 'ok',
  detail: Record<string, unknown> = {}
): Promise<void> {
  const last_run_at = new Date().toISOString()
  const record: AutomationRunRecord = {
    job_id: jobId,
    job_name: jobName,
    last_run_at,
    status,
    detail,
  }

  if (testRuns) {
    testRuns.set(jobId, record)
    return
  }
  if (!supabase) {
    if (process.env.NODE_ENV === 'production') console.error('[automation-runs] Database not configured', jobId)
    return
  }
  const { error } = await supabase.from('automation_runs').upsert(record, { onConflict: 'job_id' })
  if (error) console.error('[automation-runs] Database heartbeat failed', jobId, error.code)
}

/** These are handler receipts, not evidence that the timer itself is healthy. */
export async function getLatestAutomationRuns(): Promise<Record<string, AutomationRunRecord>> {
  if (testRuns) return Object.fromEntries(testRuns)
  if (!supabase) throw new Error('Database not configured')

  const timeout = AbortSignal.timeout(6000)
  const [receipts, events] = await Promise.all([
    // job_id is the primary key. This read returns at most one row per known job.
    supabase.from('automation_runs').select('job_id, job_name, last_run_at, status, detail')
      .in('job_id', [...schedules.map(job => job.id), 'reputation-scan', 'suppression-sync'])
      .abortSignal(timeout),
    supabase.from('suppression_list').select('created_at')
      .order('created_at', { ascending: false }).limit(1).abortSignal(timeout),
  ])
  if (receipts.error || events.error) throw new Error('Automation activity lookup failed')
  const result: Record<string, AutomationRunRecord> = {}
  for (const row of receipts.data ?? []) result[row.job_id] = row
  const latestEvent = events.data?.[0]?.created_at
  if (latestEvent && !result['suppression-sync']) {
    result['suppression-sync'] = {
      job_id: 'suppression-sync',
      job_name: 'Suppression event',
      last_run_at: latestEvent,
      status: 'event',
    }
  }
  return result
}

export function _resetAutomationRunsForTesting(initial: AutomationRunRecord[] = []) {
  if (process.env.NODE_ENV === 'production') throw new Error('Test fixtures disabled in production')
  testRuns = new Map(initial.map(row => [row.job_id, row]))
}
