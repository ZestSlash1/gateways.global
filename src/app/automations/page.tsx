'use client'

import React, { useEffect, useState } from 'react'
import { GitFork, Clock, Zap, Flame, ShieldCheck, MailWarning, Send } from 'lucide-react'
import { fetchAuditLog, type AuditLogEntry } from '@/lib/supabase'

interface BackgroundJob {
  id: string
  name: string
  description: string
  schedule: string
  Icon: React.ComponentType<{ className?: string }>
  // audit_log actions this job writes, used to show its real last run.
  auditActions?: string[]
}

// These mirror the systemd timers / event hooks actually installed on the
// server (conduit-*.timer) - keep in sync if a schedule changes.
const JOBS: BackgroundJob[] = [
  {
    id: 'warmup-advance',
    name: 'Adaptive warmup ramp',
    description:
      'Rolls each mailbox forward one day: raises its cap ~20% after a clean day of sending, holds it after a day without sends, and halves it on a bounce or complaint breach.',
    schedule: 'Daily at 00:05 UTC',
    Icon: Flame,
    // warmup_hold is what a night without sends writes -- the usual case
    // while nothing is running.
    auditActions: ['warmup_advance', 'warmup_rollback', 'warmup_hold'],
  },
  {
    id: 'bounce-guard',
    name: 'Bounce circuit breaker',
    description:
      'Checks running campaigns and pauses any whose bounce or complaint rate crosses the safety threshold.',
    schedule: 'Every 15 minutes',
    Icon: ShieldCheck,
  },
  {
    id: 'process-bounces',
    name: 'Bounce scanner',
    description:
      'Reads returned mail in each sending mailbox, suppresses hard bounces so they are never mailed again, and counts policy blocks against the campaign and mailbox.',
    schedule: 'Every 15 minutes',
    Icon: MailWarning,
  },
  {
    id: 'resume-blasts',
    name: 'Stalled blast resume',
    description:
      'Picks up a running campaign whose dispatch stopped mid-send and continues sending its remaining queue.',
    schedule: 'Every 5 minutes',
    Icon: Send,
  },
  {
    id: 'reputation-scan',
    name: 'Blocklist scan',
    description:
      'Looks up the sending IP on Spamhaus ZEN, Barracuda and SpamCop, and each sending domain on Spamhaus DBL and SURBL. Logs an entry when anything is listed or a lookup fails.',
    schedule: 'Daily at 06:15 UTC',
    Icon: ShieldCheck,
  },
  {
    id: 'suppression-sync',
    name: 'Suppression sync',
    description:
      'Unsubscribes and hard bounces are written to the blocklist as they happen, and every upload and send is checked against it.',
    schedule: 'On every unsubscribe / bounce event',
    Icon: Zap,
  },
]

function formatWhen(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  // UTC, like the schedules above.
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
}

export default function AutomationsPage() {
  // Newest entry per job (undefined = none, 'error' = read failed). Each job
  // is queried for its own actions: the newest-100 scan used to miss them.
  const [latest, setLatest] = useState<Record<string, AuditLogEntry | null | 'error'>>({})

  useEffect(() => {
    let cancelled = false
    for (const job of JOBS) {
      if (!job.auditActions) continue
      fetchAuditLog({ actions: job.auditActions, limit: 1 })
        .then((rows) => !cancelled && setLatest((prev) => ({ ...prev, [job.id]: rows[0] ?? null })))
        .catch((err) => {
          console.error(`Failed to load last run of ${job.id}:`, err)
          if (!cancelled) setLatest((prev) => ({ ...prev, [job.id]: 'error' }))
        })
    }
    return () => {
      cancelled = true
    }
  }, [])

  const lastRun = (job: BackgroundJob): string => {
    if (!job.auditActions) return 'Not recorded'
    const hit = latest[job.id]
    if (hit === undefined) return 'Loading…'
    if (hit === 'error') return 'Could not load'
    return hit ? formatWhen(hit.created_at) : 'No runs recorded yet'
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-xl bg-[#0A041A] text-white shadow-xs">
          <GitFork className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Automations
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            The background jobs that keep sending safe. These run on the server on a fixed
            schedule and can&apos;t be switched on or off from here.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {JOBS.map((job) => (
          <div key={job.id} className="dispatch-card p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-slate-100 text-slate-600 shrink-0">
                <job.Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">{job.name}</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{job.description}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {job.schedule}
              </span>
              <span className="text-slate-500">
                Last run: <span className="font-semibold text-slate-700">{lastRun(job)}</span>
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
