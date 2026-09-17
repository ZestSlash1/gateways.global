'use client'

import React from 'react'
import { MoreVertical, ShieldCheck, AlertTriangle, TrendingUp, Info } from 'lucide-react'

interface DeliverabilityCardProps {
  score?: number
  spamRate?: number
  bounceRate?: number
  rampDay?: number
  totalRampDays?: number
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
    date?: string
    reason?: string
    oldCap?: number
    newCap?: number
  }
}

export function DeliverabilityCard({
  score = 0,
  spamRate = 0,
  bounceRate = 0,
  rampDay = 2,
  totalRampDays = 25,
  dailyCap = 250,
  sentToday = 0,
  remainingToday = 250,
  targetCap = 25000,
  bounceRateYesterday = 0,
  complaintRateYesterday = 0,
  sentYesterday = 0,
  bouncesYesterday = 0,
  complaintsYesterday = 0,
  recentRollback,
}: DeliverabilityCardProps) {
  // Adaptive warmup progression path (B.1a illustrative trajectory up to 25k target)
  const adaptiveTiers = [
    { label: 'Day 1', cap: '250', minDay: 1 },
    { label: 'Day 2', cap: '500', minDay: 2 },
    { label: 'Day 3', cap: '1k', minDay: 3 },
    { label: 'Day 4', cap: '2k', minDay: 4 },
    { label: 'Day 5', cap: '3k', minDay: 5 },
    { label: 'Day 6', cap: '4.5k', minDay: 6 },
    { label: 'Day 8', cap: '10k', minDay: 8 },
    { label: 'Day 10', cap: '17k', minDay: 10 },
    { label: 'Day 12+', cap: '25k', minDay: 12 },
  ]

  return (
    <div className="dispatch-card p-5 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight flex items-center gap-2">
              <span>Deliverability & Warmup</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                Day {rampDay} Adaptive Ramp
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Automated circuit breaker & reputation protection scaling to {targetCap.toLocaleString()} emails/day.
            </p>
          </div>
          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>

        {/* Rollback Alert Banner (if rollback occurred) */}
        {recentRollback?.occurred && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-[11px] flex items-center gap-1.5">
                <span>Warmup Rollback Enforced</span>
                {recentRollback.oldCap && recentRollback.newCap && (
                  <span className="font-mono text-[10px] bg-amber-200/60 px-1.5 py-0.2 rounded">
                    {recentRollback.oldCap} → {recentRollback.newCap}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-amber-700 leading-tight">
                {recentRollback.reason || 'Threshold breach detected on prior day. Cap rolled back 50% to protect domain reputation.'}
              </p>
            </div>
          </div>
        )}

        {/* Score & Today's Allowance Display */}
        <div className="flex items-baseline justify-between my-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {score}/100
            </span>
            <span className="text-xs font-semibold text-slate-500">Placement</span>
          </div>

          <div className="text-right">
            <span className="text-xs font-bold text-indigo-600 font-mono">
              {remainingToday} / {dailyCap} left
            </span>
            <span className="text-[10px] text-slate-400 block font-medium">
              Today&apos;s Send Allowance
            </span>
          </div>
        </div>

        {/* Segmented Placement Bar */}
        <div className="my-3">
          <div className="h-3.5 w-full bg-slate-100 rounded-lg p-0.5 flex overflow-hidden border border-slate-200/60">
            {/* Active Placement Segment */}
            <div
              className="h-full bg-gradient-to-r from-[#3382F9] to-[#72A7FA] rounded-md transition-all duration-700"
              style={{ width: `${score}%` }}
            />
            {/* Striped Remaining Segment */}
            <div className="flex-1 striped-bar-pattern rounded-r-md" />
          </div>
          <div className="flex justify-between items-center text-[10px] text-slate-400 mt-1 font-medium">
            <span>Critical (0)</span>
            <span className="text-[#3382F9] font-bold">
              {score >= 60 ? 'Healthy Inbox' : score > 0 ? 'At Risk' : 'Cold IP (Warming)'} ({score})
            </span>
            <span>Target (100)</span>
          </div>
        </div>

        {/* Adaptive Warmup Ramp Timeline */}
        <div className="pt-2 pb-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1.5">
            <span className="flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
              <span>Adaptive Ramp Schedule:</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500 font-normal">
              {sentToday} sent today • {remainingToday} remaining
            </span>
          </div>
          <div className="grid grid-cols-9 gap-1 items-end pt-1">
            {adaptiveTiers.map((tier) => {
              const isCurrent = rampDay === tier.minDay || (tier.minDay === 12 && rampDay >= 12)
              const isPast = !isCurrent && tier.minDay < rampDay

              return (
                <div key={tier.label} className="flex flex-col items-center gap-1 group">
                  <div
                    className={`w-full h-7 rounded-md flex items-center justify-center text-[8px] font-mono font-bold transition-all ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
                        : isPast
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                    }`}
                    title={`${tier.label}: target cap of ~${tier.cap} emails/day`}
                  >
                    {tier.cap}
                  </div>
                  <span
                    className={`text-[7px] font-medium leading-none text-center ${
                      isCurrent ? 'font-bold text-indigo-700' : 'text-slate-400'
                    }`}
                  >
                    {tier.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Real Deliverability & Prior Day Metrics */}
      <div className="pt-3 border-t border-slate-100 space-y-1.5 mt-2">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
          <span>Yesterday&apos;s Metrics:</span>
          <span className="text-[10px] font-mono text-slate-400 font-normal">
            {sentYesterday > 0 ? `${sentYesterday} sent` : 'No sends yesterday'}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Bounce rate</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${bounceRateYesterday <= 2 ? 'bg-[#6DC786]' : 'bg-[#E11D48]'}`} />
            {bounceRateYesterday <= 2 ? 'Clean' : 'Breach'} ({bounceRateYesterday.toFixed(1)}%)
            {bouncesYesterday > 0 && <span className="text-[10px] text-slate-400 font-normal">({bouncesYesterday})</span>}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Complaint rate</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${complaintRateYesterday <= 0.1 ? 'bg-[#6DC786]' : 'bg-[#E11D48]'}`} />
            {complaintRateYesterday <= 0.1 ? 'Clean' : 'Breach'} ({complaintRateYesterday.toFixed(3)}%)
            {complaintsYesterday > 0 && <span className="text-[10px] text-slate-400 font-normal">({complaintsYesterday})</span>}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
          <span className="text-slate-500">Domain auth & PTR</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#3382F9]" />
            Verified (SPF/DKIM/DMARC/PTR)
          </span>
        </div>
      </div>
    </div>
  )
}
