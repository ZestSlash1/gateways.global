import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import schedules from '../../../tools/runner/jobs.json'
import type { AutomationRunRecord } from './automation-runs'

const snapshot = z.object({
  id: z.string(),
  startedAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  attempts: z.number().int().nonnegative(),
  state: z.enum(['ok', 'idle', 'running', 'retrying', 'failed']),
  detail: z.string().max(240),
  lastFailure: z.object({ at: z.string().datetime(), detail: z.string().max(240) }).nullable(),
})

export interface RunnerHealth {
  id: string
  name: string
  description: string
  schedule: string
  state: z.infer<typeof snapshot>['state'] | 'missing' | 'stale'
  attempts: number
  lastRunAt: string | null
  detail: string
  lastFailure: { at: string; detail: string } | null
}

const minute = 60_000

// Manual requests can write the database heartbeat. They cannot clear a
// failed or stale timer report. Before the first tick we show the timestamp
// of the old handler separately, without claiming that the runner is healthy.
export async function runnerHealth(
  runs: Record<string, AutomationRunRecord>,
  now = Date.now(),
  dir = '/var/lib/conduit-runner'
): Promise<RunnerHealth[]> {
  return Promise.all(schedules.map(async job => {
    const period = job.minutes * minute
    const offset = (job.offsetMinutes ?? 0) * minute
    const due = Math.floor((now - offset) / period) * period + offset
    const base = {
      id: job.id, name: job.name, description: job.description,
      schedule: job.minutes === 1440 ? 'Daily at 00:05 UTC' : `Every ${job.minutes} min`,
    }
    try {
      const data = await readFile(join(dir, job.id + '.json'), 'utf8')
      const report = snapshot.parse(JSON.parse(data))
      if (report.id !== job.id || Date.parse(report.updatedAt) > now + minute) throw new Error('Bad report')
      const running = report.state === 'running' || report.state === 'retrying'
      const late = running
        ? now - Date.parse(report.updatedAt) > 3 * minute
        : Date.parse(report.updatedAt) < (now - due >= 2 * minute ? due : due - period)
      const stale = late && report.state !== 'failed'
      return {
        ...base,
        state: stale ? 'stale' as const : report.state,
        detail: stale
          ? running ? 'Progress reports stopped mid-run. Inspect the service log.' : 'Scheduled run overdue. Check the timer.'
          : report.detail,
        lastRunAt: report.startedAt,
        attempts: report.attempts,
        lastFailure: report.lastFailure,
      }
    } catch (err) {
      const absent = (err as NodeJS.ErrnoException).code === 'ENOENT'
      const lastRunAt = runs[job.id]?.last_run_at || null
      return {
        ...base, state: 'missing' as const, lastRunAt, attempts: 0, lastFailure: null,
        detail: !absent ? 'Runner report unreadable. Check file permissions and format.'
          : lastRunAt ? 'Last handler activity shown. Waiting for the first runner report.'
          : 'No report received. Check the timer if its first run is overdue.',
      }
    }
  }))
}

export function runnerAlerts(jobs: RunnerHealth[]): string[] {
  return jobs.filter(job => ['stale', 'failed', 'missing', 'retrying'].includes(job.state))
    .map(job => `${job.name} · ${job.detail}`)
}
