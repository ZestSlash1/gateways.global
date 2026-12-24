'use client'

import Link from 'next/link'
import { ArrowRight, Clock3, ShieldCheck, Workflow } from 'lucide-react'
import { useOperationalData } from '@/lib/hooks/useOperationalData'

type Job = {
  id: string; status: string; label: string | null; total: number; checked: number
  provider: string; error: string | null; updatedAt: string
}
type Worker = { id: string; name: string; state: string; lastRunAt: string | null }
type Health = { jobs: Worker[]; alerts: string[] }

async function read<T extends { jobs: unknown[] }>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]) })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const payload = await response.json()
  if (!Array.isArray(payload?.jobs)) throw new Error('Invalid job report')
  return payload
}

const loadJobs = (signal: AbortSignal) => read<{ jobs: Job[] }>('/api/verification/jobs', signal)
const loadHealth = (signal: AbortSignal) => read<Health>('/api/automations', signal)

function ReadError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div role="alert" className="ops-notice flex flex-wrap justify-between gap-2" data-tone="danger">
      Status unavailable ({error}). Figures may be stale.
      <button type="button" onClick={retry} className="underline">Retry</button>
    </div>
  )
}

export function Operations() {
  const jobs = useOperationalData(loadJobs)
  const workers = useOperationalData(loadHealth)
  const open = jobs.data?.jobs.filter(job => !['completed', 'cancelled', 'canceled'].includes(job.status))
  const visible = open?.length ? open : jobs.data?.jobs.slice(0, 1)
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section className="ops-panel">
        <div className="ops-panel-head">
          <h2 className="flex gap-2 items-center"><ShieldCheck size={18} className="text-primary" />Verification</h2>
          <Link href="/validator" className="ops-link">Open queue <ArrowRight size={14} /></Link>
        </div>
        <div className="ops-body space-y-4 text-sm">
          {jobs.error && <ReadError error={jobs.error} retry={jobs.refresh} />}
          {!jobs.error && !jobs.data && <p role="status">Loading jobs…</p>}
          {!jobs.error && !visible?.length && jobs.data && <p className="text-muted-foreground">No checks yet. Import a list in Verification to see progress here.</p>}
          {visible?.map(job => (
            <div key={job.id} className="space-y-2.5">
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <p className="font-semibold truncate" title={job.label || job.provider}>{job.label || job.provider}</p>
                  <p className="text-xs text-muted-foreground mt-1">{job.provider} · {job.checked.toLocaleString()} of {job.total.toLocaleString()} checked</p>
                </div>
                <span className="ops-status capitalize" data-tone={job.error || job.status === 'failed' ? 'danger' : job.status === 'completed' ? 'success' : job.status === 'running' ? 'info' : 'warning'}>{job.status}</span>
              </div>
              <div className="ops-progress" aria-hidden><span style={{ width: Math.min(100, job.checked / Math.max(1, job.total) * 100) + '%' }} /></div>
              {job.error && <p className="text-danger-strong text-xs break-words">{job.error}</p>}
              {job.updatedAt && <p className="text-xs text-muted-foreground flex gap-1 items-center"><Clock3 size={13} /> Updated {new Date(job.updatedAt).toLocaleString()}</p>}
            </div>
          ))}
        </div>
      </section>
      <section className="ops-panel">
        <div className="ops-panel-head">
          <h2 className="flex gap-2 items-center"><Workflow size={18} className="text-primary" />Background jobs</h2>
          <Link href="/automations" className="ops-link">View runs <ArrowRight size={14} /></Link>
        </div>
        <div className="ops-body space-y-2 text-sm">
          {workers.error && <ReadError error={workers.error} retry={workers.refresh} />}
          {!workers.error && !workers.data && <p role="status">Loading runs…</p>}
          {workers.data?.alerts.map((alert, i) => <p key={i} role="alert" className="ops-notice" data-tone="warning">{alert}</p>)}
          {workers.data?.jobs.length === 0 && <p className="text-muted-foreground">No job reports available.</p>}
          {workers.data?.jobs.map(worker => (
            <div key={worker.id} className="flex justify-between gap-2 items-center text-[13px]">
              <span>{worker.name}</span>
              <span className="ops-status capitalize" data-tone={worker.state === 'ok' ? 'success' : worker.state === 'failed' ? 'danger' : worker.state === 'running' ? 'info' : worker.state === 'idle' ? undefined : 'warning'}>
                {worker.state === 'ok' ? 'Healthy' : worker.state}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
