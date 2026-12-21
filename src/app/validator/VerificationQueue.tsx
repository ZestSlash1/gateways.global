'use client'

import { queueView } from './queue-view'
import { useEffect, useState } from 'react'
import { RefreshCw, Pause, Play, Square, RotateCcw } from 'lucide-react'
import type { VerificationTelemetry } from '@/lib/mailbox-verdict'

type Job = {
  id: string
  label: string | null
  status: string
  provider: string
  checked: number
  total: number
  updatedAt: string
  telemetry?: VerificationTelemetry
  error?: string
}

const n = (value: number) => value.toLocaleString()
const clock = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function VerificationQueue({ provider, running, onReview }: { provider: string; running: boolean; onReview: (emails: string[], label: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>()
  const [revision, refresh] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    async function load() {
      try {
        const response = await fetch('/api/verification/jobs', { cache: 'no-store', signal: controller.signal })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data.jobs)) throw new Error(data.error || 'Queue unavailable')
        if (!controller.signal.aborted) {
          setJobs(data.jobs)
        }
        // Refresh detached jobs too. The scheduled worker also runs with no browser open.
        const active = data.jobs.filter((j: Job) => j.status === 'running' || j.status === 'paused')
        const failures: string[] = []
        if (!running && active.length && !document.hidden) {
          for (const job of active) {
            const result = await fetch('/api/verification/jobs', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: job.id, action: 'sync' }), signal: controller.signal,
            })
            if (!result.ok) {
              const detail = await result.json().catch(() => null)
              failures.push((job.label || 'Mailbox check') + ' · ' + (detail?.error || 'Sync returned HTTP ' + result.status))
            }
          }
        }
        if (!controller.signal.aborted) {
          setError(failures.length ? failures.join(' / ') + '. Showing saved progress. Retrying automatically.' : '')
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Queue unavailable')
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, 7000)
      }
    }
    void load()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [revision, running])

  async function act(id: string, action: string) {
    if (action === 'cancel' && !window.confirm('Cancel this job and keep completed checks?')) return
    const paid = action === 'retry' && provider === 'zerobounce'
    if (paid && !window.confirm('Submit unresolved addresses to ZeroBounce using paid credits?')) return
    setBusy(id)
    setNotice('')
    try {
      const res = await fetch('/api/verification/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action, provider: action === 'retry' ? provider : undefined, confirmPaid: paid }) })
      const data = await res.json()
      if (!res.ok || data.errors?.length) throw new Error(data.error || data.errors?.[0] || 'Job action failed')
      if (action === 'review') {
        onReview(data.emails, jobs?.find(job => job.id === id)?.label || 'Saved list')
        return
      }
      setNotice(action === 'retry' ? n(data.submitted) + ' queued · ' + n(data.reused) + ' current results · ' + n(data.excluded) + ' excluded by history' : 'Job ' + data.job.status)
    } catch (err) {
      setNotice('Action failed. ' + (err instanceof Error ? err.message : 'Refresh and try again.'))
    } finally {
      setBusy('')
      refresh(v => v + 1)
    }
  }
  const { current, history } = queueView(jobs ?? [])
  const visible = expanded ? [...current, ...history] : current
  return <section className="ops-panel" aria-label="Verification queue">
    <div className="ops-panel-head">
      <div><h2>Verification queue</h2><p>Checks continue when you leave. History includes up to 12 recent outcomes.</p></div>
      <div className="flex gap-2">
        {history.length > 0 && <button aria-expanded={expanded} className="ops-button" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'History (' + history.length + ')'}</button>}
        <button className="ops-button" onClick={() => refresh(v => v + 1)}><RefreshCw size={14}/> Refresh</button>
      </div>
    </div>
    {error && <div role="alert" className="ops-notice" data-tone="warning">{error}</div>}
    {notice && <div role="status" className="ops-notice" data-tone={notice.startsWith('Action failed') ? 'danger' : 'info'}>{notice}</div>}
    {!error && !jobs?.length && <p className="ops-body text-sm text-muted-foreground">{jobs ? 'No bulk checks yet. Add a list below to get started.' : 'Loading queue…'}</p>}
    {visible.map(job => {
      const t = job.telemetry
      const active = ['running', 'paused'].includes(job.status)
      const stale = job.status === 'running' && Date.parse(job.updatedAt) < Date.now() - 600000
      const pending = Math.max(0, job.total - job.checked)
      const unresolved = pending + (t?.unknown || 0)
      const disabled = Boolean(busy)
      const submitting = job.status === 'submitting'
      const preparing = !t?.waiting && active && job.status === 'running' && job.provider === 'smtp-checker' && t && !t.mx && !t.pausedUntil
      const delayed = submitting && Date.parse(job.updatedAt) < Date.now() - 300000
      return <article className="ops-body space-y-3 border-b last:border-0" key={job.id}>
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold wrap-anywhere">{job.label || 'Mailbox check'}</h3>
            <p className="text-xs mt-1 text-muted-foreground">{job.provider} · Updated {clock(job.updatedAt)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="ops-status capitalize" data-tone={stale || job.error || t?.pausedUntil ? 'warning' : job.status === 'completed' ? 'success' : 'info'}>{stale ? 'Stale' : t?.pausedUntil ? 'Rate limited' : t?.waiting && job.status === 'running' ? 'Queued' : job.status}</span>
            <button disabled={disabled || running} className="ops-button" onClick={() => act(job.id, 'review')}>Review now</button>
            {active && job.provider === 'smtp-checker' && <>
              <button disabled={disabled} className="ops-button" onClick={() => act(job.id, job.status === 'paused' ? 'resume' : 'pause')}>{job.status === 'paused' ? <><Play size={14}/> Resume</> : <><Pause size={14}/> Pause</>}</button>
              <button disabled={disabled} className="ops-button" data-variant="danger" onClick={() => act(job.id, 'cancel')}><Square size={13}/> Cancel</button>
            </>}
            {provider === 'smtp-checker' && job.provider === 'smtp-checker' && !active && job.status !== 'submitting' && (unresolved > 0 || job.status === 'failed') &&
              <button disabled={disabled} className="ops-button" onClick={() => act(job.id, 'retry')}><RotateCcw size={14}/> Retry unresolved</button>}
          </div>
        </div>
        {submitting ? <p role="status" className="ops-notice" data-tone={delayed || job.error ? 'warning' : 'info'}>
          {n(job.total)} addresses · {delayed || job.error ? 'Upload confirmation is overdue. Check the provider before retrying.' :
            'Waiting for the checker to accept the list. Progress will appear automatically.'}
        </p> : <>
        <div className="flex flex-wrap justify-between text-xs gap-2">
          <strong>{n(job.checked)} / {n(job.total)} processed</strong>
          <span>{active ? n(pending) + ' pending' : n(pending) + ' unchecked'}
            {active && !!t?.perMinute && ' · ' + n(t.perMinute) + '/min'}
            {active && !!t?.etaSeconds && ' · about ' + (t.etaSeconds >= 3600 ? (t.etaSeconds / 3600).toFixed(1) + ' h' : Math.ceil(t.etaSeconds / 60) + ' min') + ' left for mailbox checks'}</span>
        </div>
        <div className="h-2 rounded-sm overflow-hidden bg-muted flex" role="progressbar" aria-label="Checked" aria-valuemin={0} aria-valuenow={job.checked} aria-valuemax={job.total}>
          {(t ? [t.deliverable, t.risky, t.undeliverable, t.unknown] : [job.checked]).map((count, i) =>
            <span key={i} className={['bg-primary','bg-amber-500','bg-rose-600','bg-slate-500'][i]} style={{width: 100 * count / Math.max(1, job.total) + '%'}}/>)}
        </div>
        {t ? <dl className="ops-metrics">
          <div><dt>Deliverable</dt><dd>{n(t.deliverable)}</dd></div>
          <div><dt>Risky</dt><dd>{n(t.risky)}</dd><small>{n(t.overQuota)} over quota</small></div>
          <div><dt>Undeliverable</dt><dd>{n(t.undeliverable)}</dd></div>
          <div><dt>Uncheckable</dt><dd>{n(t.uncheckable)}</dd></div>
          <div><dt>Inconclusive</dt><dd>{n(Math.max(0, t.unknown - t.uncheckable))}</dd></div>
        </dl> : <p className="text-xs text-muted-foreground">No breakdown recorded for this job.</p>}
        </>}
        {t?.waiting && job.status === 'running' && <p className="text-sm text-muted-foreground">The checker accepted this list. It will start when one of three slots opens.</p>}
        {active && !!t?.imported && <p className="text-sm text-muted-foreground">{n(t.imported)} results synced. Review now to see available verdicts while checking continues.</p>}
        {preparing && <p className="text-sm text-muted-foreground">Waiting for mailbox checks. The checker lists unsupported providers first.</p>}
        {active && t && t.uncheckable > 0 && !preparing && <p className="text-sm text-muted-foreground">Uncheckable addresses have no confirmed verdict. They are excluded from verified exports.</p>}
        {active && t?.mx && <p className="text-sm">{t.mx}{t.pausedUntil && ' · waiting until ' + clock(t.pausedUntil)}</p>}
        {t?.limits?.filter(l => l.host !== t.mx).map(l => <p className="text-sm" key={l.host}>{l.host} · waiting until {clock(l.until)}</p>)}
        {job.error && <div className="ops-notice" data-tone="warning">{job.error}</div>}
      </article>
    })}
  </section>
}
