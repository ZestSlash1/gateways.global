'use client'

import React, { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Clock, Play, Pause, Ban, Plus, ChevronDown, ChevronRight, AlertTriangle, Sparkles } from 'lucide-react'
import {
  agentsApi,
  errorText,
  describeSchedule,
  inputClass,
  primaryButton,
  secondaryButton,
  SCHEDULES,
  type Automation,
  type TaskDetail,
  type TaskStatus,
  type Workspace,
  type WorkspaceSettings,
} from './agents-api'

const STATUS_STYLES: Record<TaskStatus, string> = {
  queued: 'bg-sky-50 text-sky-700 border-sky-200',
  running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  paused: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-slate-50 text-slate-500 border-slate-200',
}
const CUSTOM = 'custom'

const AUTOMATION_TEMPLATES = [
  {
    name: 'Daily Deliverability Audit',
    title: 'Daily Deliverability Audit',
    prompt:
      'Read the Conduit overview, mailbox warmup caps, and recent bounce events. Report any mailbox issues or deliverability warnings.',
    schedule: '86400',
  },
  {
    name: 'Bounce & Ramp Guard',
    title: 'Bounce & Ramp Guard',
    prompt:
      'Check send stats and audit logs for bounce spikes, warmup holds, or domain rate limits. Propose a campaign pause if bounce thresholds are exceeded.',
    schedule: '21600',
  },
  {
    name: 'Weekly Operations Summary',
    title: 'Weekly Operations Summary',
    prompt:
      'Generate a weekly summary of campaigns, total sent emails, deliverability health, and domain warmup progress across all sending domains.',
    schedule: '604800',
  },
]

interface Props {
  workspace: Workspace
  automations: Automation[]
  settings: WorkspaceSettings | null
  canEdit: boolean
  onChanged: () => void
}

function NewAutomation({ workspace, onCreated }: { workspace: Workspace; onCreated: () => void }) {
  const [dotId, setDotId] = useState(workspace.dots[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [schedule, setSchedule] = useState('86400')
  const [customMinutes, setCustomMinutes] = useState('120')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const intervalSeconds =
    schedule === 'once' ? null : schedule === CUSTOM ? Math.round(Number(customMinutes) * 60) : Number(schedule)
  const intervalOk = intervalSeconds === null || (Number.isFinite(intervalSeconds) && intervalSeconds >= 60)
  const valid = !!dotId && prompt.trim().length >= 3 && intervalOk

  const create = async () => {
    if (!valid) return
    setSaving(true)
    setError(null)
    try {
      await agentsApi('conduit/automations', 'POST', {
        dotId,
        prompt: prompt.trim(),
        intervalSeconds,
        ...(title.trim() ? { title: title.trim() } : {}),
      })
      setPrompt('')
      setTitle('')
      onCreated()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600" /> New automation
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-indigo-500" /> Templates:
          </span>
          {AUTOMATION_TEMPLATES.map((tmpl) => (
            <button
              key={tmpl.name}
              type="button"
              onClick={() => {
                setTitle(tmpl.title)
                setPrompt(tmpl.prompt)
                setSchedule(tmpl.schedule)
              }}
              className="text-[11px] px-2 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition cursor-pointer font-medium"
            >
              {tmpl.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Dot</span>
          <select value={dotId} onChange={(e) => setDotId(e.target.value)} className={inputClass}>
            {workspace.dots.map((dot) => (
              <option key={dot.id} value={dot.id}>
                {dot.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Name (optional)</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Daily bounce check" className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Schedule</span>
          <select value={schedule} onChange={(e) => setSchedule(e.target.value)} className={inputClass}>
            {SCHEDULES.map((item) => (
              <option key={item.label} value={item.seconds === null ? 'once' : String(item.seconds)}>
                {item.label}
              </option>
            ))}
            <option value={CUSTOM}>Custom interval…</option>
          </select>
          {schedule === CUSTOM && (
            <span className="flex items-center gap-2 mt-2 text-xs text-slate-600">
              Every
              <input
                type="number"
                min={1}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                className={`${inputClass} w-24`}
              />
              minutes
            </span>
          )}
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-slate-700">What the Dot should do each time</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Read the Conduit overview, summarise bounce rates per mailbox, save the summary as a page, and propose pausing any running campaign above 2%."
          className={inputClass}
        />
      </label>
      {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] text-slate-400">
          Each run is a turn in its own conversation with the Dot. Proposed actions still wait for approval.
        </span>
        <button type="button" onClick={create} disabled={!valid || saving} className={primaryButton}>
          <Clock className="w-3.5 h-3.5" /> {saving ? 'Creating…' : 'Create automation'}
        </button>
      </div>
    </Card>
  )
}

function Runs({ taskId }: { taskId: string }) {
  const [detail, setDetail] = useState<TaskDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  React.useEffect(() => {
    let cancelled = false
    agentsApi<TaskDetail>(`tasks/${encodeURIComponent(taskId)}`)
      .then((data) => !cancelled && setDetail(data))
      .catch((err) => !cancelled && setError(errorText(err)))
    return () => {
      cancelled = true
    }
  }, [taskId])
  if (error) return <p className="text-xs text-rose-700">{error}</p>
  if (!detail) return <p className="text-xs text-slate-400">Loading runs…</p>
  if (detail.runs.length === 0) return <p className="text-xs text-slate-500">No runs yet.</p>
  return (
    <ul className="space-y-2">
      {detail.runs.slice(0, 10).map((run) => (
        <li key={run.id} className="rounded-xl border border-slate-200 p-3 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>{new Date(run.startedAt).toLocaleString()}</span>
            <span>{run.status}</span>
          </div>
          {run.result?.text && (
            <pre className="text-xs text-slate-700 whitespace-pre-wrap max-h-64 overflow-auto">{run.result.text}</pre>
          )}
          {run.error && <p className="text-xs text-rose-700">{run.error}</p>}
        </li>
      ))}
    </ul>
  )
}

export function AutomationsPanel({ workspace, automations, settings, canEdit, onChanged }: Props) {
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dotName = (id: string | null) => workspace.dots.find((dot) => dot.id === id)?.name ?? 'Unknown Dot'
  const shown = automations.filter((task) => !filter || task.dotId === filter)

  const act = async (task: Automation, action: 'run' | 'pause' | 'cancel') => {
    if (action === 'cancel' && !window.confirm('Cancel this automation? It will not run again.')) return
    setBusy(task.id)
    setError(null)
    try {
      await agentsApi(`tasks/${encodeURIComponent(task.id)}/actions`, 'POST', { action })
      onChanged()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const reschedule = async (task: Automation, value: string) => {
    setBusy(task.id)
    setError(null)
    try {
      await agentsApi(`tasks/${encodeURIComponent(task.id)}/schedule`, 'PUT', {
        intervalSeconds: value === 'once' ? null : Number(value),
      })
      onChanged()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      {settings && !settings.researchAllowed && (
        <Card className="card-opaque p-4 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-slate-600">
            Automations need <span className="font-semibold">research allowed</span> on the Workspace tab. Until then
            new ones are refused and existing ones will not run.
          </p>
        </Card>
      )}
      {settings?.paused && (
        <Card className="card-opaque p-4 rounded-2xl flex items-start gap-3">
          <Pause className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-slate-600">All Dots are paused on the Workspace tab, so no automation runs.</p>
        </Card>
      )}

      {canEdit && workspace.dots.length > 0 && <NewAutomation workspace={workspace} onCreated={onChanged} />}

      <Card className="card-opaque p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" /> Automations
          </h3>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inputClass} sm:w-56`} aria-label="Filter by Dot">
            <option value="">All Dots</option>
            {workspace.dots.map((dot) => (
              <option key={dot.id} value={dot.id}>
                {dot.name}
              </option>
            ))}
          </select>
        </div>
        {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}
        {shown.length === 0 ? (
          <p className="text-xs text-slate-500">No automations yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((task) => {
              const finished = task.status === 'cancelled'
              return (
                <li key={task.id} className="py-3 space-y-2">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setOpen(open === task.id ? null : task.id)}
                      className="text-left flex items-start gap-2 cursor-pointer min-w-0"
                    >
                      {open === task.id ? (
                        <ChevronDown className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900 truncate">
                          {task.title ?? 'Automation'} <span className="text-slate-400 font-normal">· {dotName(task.dotId)}</span>
                        </span>
                        <span className="block text-xs text-slate-600 line-clamp-2">{task.prompt}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">
                          {describeSchedule(task.intervalSeconds)}
                          {task.nextRunAt ? ` · next run ${new Date(task.nextRunAt).toLocaleString()}` : ''}
                        </span>
                        {task.error && <span className="block text-[11px] text-rose-700 mt-0.5">{task.error}</span>}
                      </span>
                    </button>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[10px] ${STATUS_STYLES[task.status]}`}>
                        {task.status}
                      </Badge>
                      {canEdit && !finished && (
                        <select
                          value={task.intervalSeconds === null ? 'once' : String(task.intervalSeconds)}
                          onChange={(e) => reschedule(task, e.target.value)}
                          disabled={busy === task.id}
                          className="rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                          aria-label="Schedule"
                        >
                          {!SCHEDULES.some((item) => item.seconds === task.intervalSeconds) && (
                            <option value={String(task.intervalSeconds)}>{describeSchedule(task.intervalSeconds)}</option>
                          )}
                          {SCHEDULES.map((item) => (
                            <option key={item.label} value={item.seconds === null ? 'once' : String(item.seconds)}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {!finished && task.status !== 'running' && (
                        <button type="button" disabled={busy === task.id} onClick={() => act(task, 'run')} className={secondaryButton}>
                          <Play className="w-3.5 h-3.5" /> {task.status === 'paused' ? 'Resume' : 'Run now'}
                        </button>
                      )}
                      {!finished && task.status !== 'paused' && (
                        <button type="button" disabled={busy === task.id} onClick={() => act(task, 'pause')} className={secondaryButton}>
                          <Pause className="w-3.5 h-3.5" /> Pause
                        </button>
                      )}
                      {!finished && (
                        <button type="button" disabled={busy === task.id} onClick={() => act(task, 'cancel')} className={secondaryButton}>
                          <Ban className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                  {open === task.id && (
                    <div className="pl-6">
                      <Runs taskId={task.id} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
