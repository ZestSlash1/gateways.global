'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, TrendingUp } from 'lucide-react'
import { WARMUP_START_CAP, WARMUP_TARGET_CAP, warmupScheduleCaps } from '@/lib/warmup-guard'

type DomainDnsSummary = { domain: string; state: string; dnsStatus: 'verified' | 'warning' | 'failed' }

interface DeliverabilityCardProps {
  /** Highest ramp_day (calendar days since the mailbox started) among sending mailboxes. */
  rampDay?: number
  /** Today's cap of each sending mailbox. */
  mailboxCaps?: number[]
  dailyCap?: number
  sentToday?: number
  remainingToday?: number
  targetCap?: number
  bounceRateYesterday?: number
  complaintRateYesterday?: number
  sentYesterday?: number
  bouncesYesterday?: number
  complaintsYesterday?: number
  recentRollback?: {
    occurred: boolean
    mailbox?: string
    date?: string
    reason?: string
    oldCap?: number
    newCap?: number
    sentYesterday?: number
    bouncesYesterday?: number
  }
  /** Paused mailboxes' numbers, shown apart from the sending pool's. */
  restingYesterday?: { sent: number; bounces: number; domains: string[] }
}

export function DeliverabilityCard({
  rampDay = 0,
  mailboxCaps = [],
  dailyCap = 0,
  sentToday = 0,
  remainingToday = 0,
  targetCap = WARMUP_TARGET_CAP,
  bounceRateYesterday = 0,
  complaintRateYesterday = 0,
  sentYesterday = 0,
  bouncesYesterday = 0,
  complaintsYesterday = 0,
  recentRollback,
  restingYesterday,
}: DeliverabilityCardProps) {
  // Live DNS status of the domains mail actually goes out from (this row
  // used to be a hardcoded "Verified (SPF/DKIM/DMARC/PTR)").
  const [dns, setDns] = useState<DomainDnsSummary[] | null>(null)
  const [dnsError, setDnsError] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetch('/api/domains', { cache: 'no-store' })
      .then((res) => res.json())
      .then((body) => {
        if (cancelled) return
        if (body?.ok) setDns(body.domains as DomainDnsSummary[])
        else setDnsError(true)
      })
      .catch(() => !cancelled && setDnsError(true))
    return () => {
      cancelled = true
    }
  }, [])
  const sendingDomains = (dns || []).filter((d) => d.state === 'active')
  const verifiedCount = sendingDomains.filter((d) => d.dnsStatus === 'verified').length
  // 'warning' means a check couldn't complete (lookup or mail-server API
  // failed) -- that isn't a DNS record to fix.
  const failedCount = sendingDomains.filter((d) => d.dnsStatus === 'failed').length
  const usedPercent = dailyCap > 0 ? Math.min(100, Math.round((sentToday / dailyCap) * 100)) : 0

  // The ramp is per mailbox and moves on clean sending days (+20%, min +5),
  // not calendar days: ramp_day also advances on days with no sends. So the
  // schedule is indexed by clean days and "you are here" comes from the caps.
  const schedule = warmupScheduleCaps(WARMUP_START_CAP, targetCap)
  const stepOf = (cap: number) => {
    let idx = 0
    schedule.forEach((c, i) => {
      if (cap >= c) idx = i
    })
    return idx
  }
  const currentSteps = new Set(mailboxCaps.map(stepOf))
  const lowestCap = mailboxCaps.length > 0 ? Math.min(...mailboxCaps) : 0
  const cleanDaysLeft = mailboxCaps.length > 0 ? schedule.length - 1 - stepOf(lowestCap) : null
  const shownSteps = schedule
    .map((cap, i) => ({ cap, i }))
    .filter(({ i }) => i <= 6 || i % 2 === 0 || i === schedule.length - 1)

  return (
    <div className="dispatch-card p-5 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight flex items-center gap-2">
              <span>Deliverability & Warmup</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {mailboxCaps.length === 0
                  ? 'No sending mailboxes'
                  : lowestCap === Math.max(...mailboxCaps)
                    ? `${lowestCap}/day per mailbox`
                    : `${lowestCap}–${Math.max(...mailboxCaps)}/day per mailbox`}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Per-mailbox caps grow toward {targetCap.toLocaleString()} emails/day after clean sending days.
            </p>
          </div>
        </div>

        {/* Cap cut on a mailbox that is still sending */}
        {recentRollback?.occurred && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-[11px] flex items-center gap-1.5 flex-wrap">
                <span>Daily cap cut{recentRollback.mailbox ? ` for ${recentRollback.mailbox}` : ''}</span>
                {recentRollback.oldCap !== undefined && recentRollback.newCap !== undefined && (
                  <span className="font-mono text-[10px] bg-amber-200/60 px-1.5 py-0.2 rounded">
                    {recentRollback.oldCap} → {recentRollback.newCap}/day
                  </span>
                )}
              </div>
              <p className="text-[10px] text-amber-700 leading-tight">
                {recentRollback.bouncesYesterday !== undefined && recentRollback.sentYesterday !== undefined
                  ? `${recentRollback.bouncesYesterday.toLocaleString()} bounces/blocks against ${recentRollback.sentYesterday.toLocaleString()} sends the previous day (over the 2% limit).`
                  : recentRollback.reason || 'Bounce or complaint rate over the limit the previous day.'}
              </p>
            </div>
          </div>
        )}

        {/* Today's allowance (the old "N/100 Placement" was a delivered rate, not inbox placement) */}
        <div className="flex items-baseline justify-between my-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {sentToday.toLocaleString()}
              <span className="text-base font-bold text-slate-400"> / {dailyCap.toLocaleString()}</span>
            </span>
            <span className="text-xs font-semibold text-slate-500">sent today</span>
          </div>

          <div className="text-right">
            <span className="text-xs font-bold text-indigo-600 font-mono">{remainingToday.toLocaleString()} left</span>
            <span className="text-[10px] text-slate-400 block font-medium">across sending mailboxes</span>
          </div>
        </div>

        <div className="my-3">
          <div className="h-3.5 w-full bg-slate-100 rounded-lg p-0.5 flex overflow-hidden border border-slate-200/60">
            <div
              className="h-full bg-gradient-to-r from-[#3382F9] to-[#72A7FA] rounded-md transition-all duration-700"
              style={{ width: `${usedPercent}%` }}
            />
            <div className="flex-1 striped-bar-pattern rounded-r-md" />
          </div>
          <div className="flex justify-between items-center text-[10px] text-slate-400 mt-1 font-medium">
            <span>0</span>
            <span className="text-[#3382F9] font-bold">{usedPercent}% of today&apos;s warmup cap used</span>
            <span>{dailyCap.toLocaleString()}</span>
          </div>
        </div>

        {/* Adaptive Warmup Ramp Timeline */}
        <div className="pt-2 pb-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1.5">
            <span className="flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
              <span>Warmup ramp (per mailbox):</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500 font-normal">
              {sentToday} sent today • {remainingToday} remaining
            </span>
          </div>
          <div
            className="grid gap-1 items-end pt-1"
            style={{ gridTemplateColumns: `repeat(${shownSteps.length}, minmax(0, 1fr))` }}
          >
            {shownSteps.map(({ cap, i }) => {
              const isCurrent = currentSteps.has(i)
              const isPast = !isCurrent && lowestCap > 0 && i < stepOf(lowestCap)
              const label = i === schedule.length - 1 ? `${i}+` : String(i)

              return (
                <div key={i} className="flex flex-col items-center gap-1 group">
                  <div
                    className={`w-full h-7 rounded-md flex items-center justify-center text-[8px] font-mono font-bold transition-all ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
                        : isPast
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                    }`}
                    title={`After ${i} clean sending day${i === 1 ? '' : 's'}: ${cap} emails/day per mailbox`}
                  >
                    {cap}
                  </div>
                  <span
                    className={`text-[7px] font-medium leading-none text-center ${
                      isCurrent ? 'font-bold text-indigo-700' : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="mt-1.5 text-[10px] text-slate-400">
            Numbers under the bars = clean sending days. A day with no sends doesn&apos;t count; a bad day halves the cap.
            {cleanDaysLeft !== null &&
              (cleanDaysLeft > 0
                ? ` ~${cleanDaysLeft} more clean day${cleanDaysLeft === 1 ? '' : 's'} to ${targetCap}/day.`
                : ` All sending mailboxes are at ${targetCap}/day.`)}
          </div>
        </div>
      </div>

      {/* Real Deliverability & Prior Day Metrics */}
      <div className="pt-3 border-t border-slate-100 space-y-1.5 mt-2">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
          <span>Yesterday (UTC), sending mailboxes:</span>
          <span className="text-[10px] font-mono text-slate-400 font-normal">
            {sentYesterday > 0 ? `${sentYesterday.toLocaleString()} sent` : 'No sends'}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Bounce rate</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            {sentYesterday === 0 ? (
              <span className="text-slate-400 font-normal">—</span>
            ) : (
              <>
                <span className={`w-2 h-2 rounded-full ${bounceRateYesterday <= 2 ? 'bg-[#6DC786]' : 'bg-[#E11D48]'}`} />
                {bounceRateYesterday <= 2 ? 'Clean' : 'Breach'} ({bounceRateYesterday.toFixed(1)}%)
                {bouncesYesterday > 0 && <span className="text-[10px] text-slate-400 font-normal">({bouncesYesterday})</span>}
              </>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Spam complaints</span>
          <span className="text-slate-400 font-normal" title="No feedback loop is connected, so complaints are never recorded.">
            Not tracked
          </span>
        </div>

        {restingYesterday && restingYesterday.sent + restingYesterday.bounces > 0 && (
          <div className="flex items-start justify-between gap-2 text-[11px] text-slate-500">
            <span>Resting ({restingYesterday.domains.join(', ')}, paused):</span>
            <span className="font-mono text-right">
              {restingYesterday.sent.toLocaleString()} sent · {restingYesterday.bounces.toLocaleString()} bounced/blocked
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
          <span className="text-slate-500">SPF / DKIM / DMARC</span>
          <Link href="/settings" className="font-semibold text-slate-800 flex items-center gap-1.5 hover:underline">
            {dns === null ? (
              <span className="text-slate-400 font-normal">{dnsError ? 'Could not check' : 'Checking…'}</span>
            ) : sendingDomains.length === 0 ? (
              <span className="text-slate-400 font-normal">No domain is sending</span>
            ) : (
              <>
                <span
                  className={`w-2 h-2 rounded-full ${verifiedCount === sendingDomains.length ? 'bg-[#6DC786]' : 'bg-[#F79009]'}`}
                />
                {verifiedCount === sendingDomains.length
                  ? `Verified on ${sendingDomains.length} sending domain${sendingDomains.length === 1 ? '' : 's'}`
                  : failedCount > 0
                    ? `${failedCount} of ${sendingDomains.length} sending domains need DNS fixes`
                    : `${sendingDomains.length - verifiedCount} of ${sendingDomains.length} couldn't be fully checked`}
              </>
            )}
          </Link>
        </div>
      </div>
    </div>
  )
}
