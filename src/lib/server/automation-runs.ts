import 'server-only'
import { supabase } from '../supabase'

export interface AutomationRunRecord {
  job_id: string
  job_name: string
  last_run_at: string
  status: string
  detail?: Record<string, unknown>
}

// In-memory fallback for local dev / testing if Supabase is offline
const fallbackRuns = new Map<string, AutomationRunRecord>()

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

  fallbackRuns.set(jobId, record)

  if (supabase) {
    try {
      const { error } = await supabase
        .from('automation_runs')
        .upsert(
          {
            job_id: jobId,
            job_name: jobName,
            last_run_at,
            status,
            detail,
          },
          { onConflict: 'job_id' }
        )
      if (error) {
        console.warn(`[automation-runs] Failed to upsert run for ${jobId}:`, error.message)
      }
    } catch (err) {
      console.warn(`[automation-runs] Exception recording run for ${jobId}:`, err)
    }
  }
}

/**
 * Reads the latest recorded execution for all automation jobs.
 * Falls back to historical audit logs / IP reputation checks / suppression list
 * if a specific job's heartbeat hasn't been recorded in automation_runs yet.
 */
export async function getLatestAutomationRuns(): Promise<Record<string, AutomationRunRecord>> {
  const result: Record<string, AutomationRunRecord> = {}

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('automation_runs')
        .select('*')

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          result[row.job_id] = {
            job_id: row.job_id,
            job_name: row.job_name,
            last_run_at: row.last_run_at,
            status: row.status,
            detail: row.detail,
          }
        }
      }
    } catch (err) {
      console.warn('[automation-runs] Failed to read automation_runs table:', err)
    }

    // Historical fallback for reputation-scan from ip_reputation_checks if missing
    if (!result['reputation-scan']) {
      try {
        const { data: repData } = await supabase
          .from('ip_reputation_checks')
          .select('checked_at, listed')
          .order('checked_at', { ascending: false })
          .limit(1)
        if (repData && repData[0]?.checked_at) {
          result['reputation-scan'] = {
            job_id: 'reputation-scan',
            job_name: 'Blocklist scan',
            last_run_at: repData[0].checked_at,
            status: repData[0].listed ? 'listed' : 'ok',
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Historical fallback for suppression-sync from suppression_list if missing
    if (!result['suppression-sync']) {
      try {
        const { data: suppData } = await supabase
          .from('suppression_list')
          .select('created_at, reason')
          .order('created_at', { ascending: false })
          .limit(1)
        if (suppData && suppData[0]?.created_at) {
          result['suppression-sync'] = {
            job_id: 'suppression-sync',
            job_name: 'Suppression sync',
            last_run_at: suppData[0].created_at,
            status: 'ok',
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Historical fallback for warmup-advance from audit_log if missing
    if (!result['warmup-advance']) {
      try {
        const { data: warmupLogs } = await supabase
          .from('audit_log')
          .select('created_at, action')
          .in('action', ['warmup_advance', 'warmup_rollback', 'warmup_hold'])
          .order('created_at', { ascending: false })
          .limit(1)
        if (warmupLogs && warmupLogs[0]?.created_at) {
          result['warmup-advance'] = {
            job_id: 'warmup-advance',
            job_name: 'Adaptive warmup ramp',
            last_run_at: warmupLogs[0].created_at,
            status: 'ok',
          }
        }
      } catch {
        // non-fatal
      }
    }
  }

  // Merge in-memory fallback for testing / offline
  for (const [id, rec] of fallbackRuns.entries()) {
    if (!result[id]) {
      result[id] = rec
    }
  }

  return result
}

export function _resetAutomationRunsForTesting(initial?: AutomationRunRecord[]) {
  fallbackRuns.clear()
  if (initial) {
    for (const r of initial) fallbackRuns.set(r.job_id, r)
  }
}
