'use client'

import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { useOperationalData } from '@/lib/hooks/useOperationalData'
import type { RunnerHealth } from '@/lib/server/runner-health'
import type { AutomationRunRecord } from '@/lib/server/automation-runs'

interface Report {
  timestamp: string
  jobs: RunnerHealth[]
  alerts: string[]
  runs: Record<string, AutomationRunRecord>
}

const states = {
  ok: ['Healthy', 'success'], idle: ['Idle', undefined], running: ['Running', 'info'],
  retrying: ['Retrying', 'warning'], failed: ['Failed', 'danger'], missing: ['No report', 'warning'],
  stale: ['Overdue', 'warning'],
} as const

function when(iso?: string | null) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'No activity recorded'
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  }) + ' UTC'
}

async function loadReport(signal: AbortSignal): Promise<Report> {
  const response = await fetch('/api/automations', {
    cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  })
  if (response.status === 401) throw new Error('Sign in to see runner reports.')
  if (!response.ok) throw new Error(`Runner reports are unavailable (HTTP ${response.status}).`)
  const data = await response.json()
  if (!data?.ok || !Array.isArray(data.jobs) || !Array.isArray(data.alerts) || !data.runs)
    throw new Error('The server returned an incomplete report.')
  return data
}

function JobRow({ job }: { job: RunnerHealth }) {
  const [label, tone] = states[job.state]
  return (
    <li className="ops-body grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_11rem] lg:grid-cols-[minmax(0,1.1fr)_11rem_minmax(0,1fr)] text-[13px]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-sm">{job.name}</h3>
          <span className="ops-status" data-tone={tone}>{label}</span>
        </div>
        <p className="text-muted-foreground mt-1">{job.description}</p>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 sm:block">
        <p className="font-medium">{when(job.lastRunAt)}</p>
        <p className="text-muted-foreground sm:mt-1">{job.schedule}</p>
      </div>
      <div className="sm:col-span-2 lg:col-auto">
        <p className={job.state === 'failed' ? 'text-danger-strong' : ''}>{job.detail}</p>
        {job.attempts > 0 && <p className="mt-1 text-muted-foreground">{job.attempts} {job.attempts === 1 ? 'attempt' : 'attempts'}</p>}
        {job.lastFailure && job.state !== 'failed' && (
          <details className="mt-1">
            <summary className="cursor-pointer text-muted-foreground">Last failure · {when(job.lastFailure.at)}</summary>
            <p className="mt-1">{job.lastFailure.detail}</p>
          </details>
        )}
      </div>
    </li>
  )
}

export default function AutomationsPage() {
  const { data, error, refresh } = useOperationalData(loadReport)
  const reputation = data?.runs['reputation-scan']
  return (
    <div className="ops-page">
      <header className="ops-heading">
        <div>
          <h1>Automations</h1>
          <p>Monitor scheduled jobs, retries and missed runs. Reports refresh every 15 seconds.</p>
        </div>
        <button type="button" onClick={refresh} className="ops-button"><RefreshCw size={15} /> Refresh</button>
      </header>
      {error && <p role="alert" className="ops-notice" data-tone="danger">{error} {data && 'Showing the last available report.'}</p>}
      {!data && !error && <p role="status" className="ops-notice">Loading runner reports…</p>}
      {data && (
        <>
          {data.alerts.length > 0 && (
            <div role="alert" className="ops-notice" data-tone={data.jobs.some(job => job.state === 'failed') ? 'danger' : 'warning'}>
              <h2 className="font-semibold">Needs attention</h2>
              <ul className="list-disc ml-5 mt-1 text-[13px]">
                {data.alerts.map(alert => <li key={alert}>{alert}</li>)}
              </ul>
            </div>
          )}
          <section className="ops-panel">
            <div className="ops-panel-head">
              <h2>Scheduled jobs</h2>
              <p>Updated {when(data.timestamp)}</p>
            </div>
            {!data.jobs.length && <p className="ops-body text-sm">No scheduled jobs found.</p>}
            <ul className="divide-y">
              {data.jobs.map(job => <JobRow key={job.id} job={job} />)}
            </ul>
          </section>
          <section className="ops-panel">
            <div className="ops-panel-head">
              <h2>Other activity</h2>
              <Link href="/audit" className="ops-link">View audit log</Link>
            </div>
            <dl className="divide-y text-[13px]">
              <div className="ops-body flex flex-wrap justify-between gap-2">
                <dt>Blocklist scan · On demand</dt>
                <dd>{reputation && <span className="mr-2 font-medium">{reputation.status}</span>}{when(reputation?.last_run_at)}</dd>
              </div>
              <div className="ops-body flex flex-wrap justify-between gap-2">
                <dt>Suppression list · On unsubscribe or bounce</dt>
                <dd>{when(data.runs['suppression-sync']?.last_run_at)}</dd>
              </div>
            </dl>
          </section>
        </>
      )}
    </div>
  )
}
