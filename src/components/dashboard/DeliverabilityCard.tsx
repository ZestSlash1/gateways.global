'use client'

import React from 'react'
import { MoreVertical, ShieldCheck } from 'lucide-react'

interface DeliverabilityCardProps {
  score?: number
  spamRate?: number
  bounceRate?: number
  rampDay?: number
  totalRampDays?: number
  dailyCap?: number
  sentToday?: number
  remainingToday?: number
}

export function DeliverabilityCard({
  score = 0,
  spamRate = 0,
  bounceRate = 0,
  rampDay = 2,
  totalRampDays = 14,
  dailyCap = 20,
  sentToday = 0,
  remainingToday = 20,
}: DeliverabilityCardProps) {
  // Cold mailbox warmup schedule tiers
  const scheduleTiers = [
    { label: 'Day 1–2', cap: 20, days: [1, 2] },
    { label: 'Day 3–4', cap: 50, days: [3, 4] },
    { label: 'Day 5–7', cap: 100, days: [5, 6, 7] },
    { label: 'Day 8–10', cap: 200, days: [8, 9, 10] },
    { label: 'Day 11–14', cap: 500, days: [11, 12, 13, 14] },
    { label: 'Day 15+', cap: 1000, days: [15] },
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
                Day {rampDay} Warmup
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Live reputation & cold mailbox ramp protection.
            </p>
          </div>
          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>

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

        {/* Warmup Ramp Schedule Progression Timeline */}
        <div className="pt-2 pb-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1.5">
            <span>Ramp Schedule:</span>
            <span className="text-[10px] font-mono text-slate-500 font-normal">
              {sentToday} sent today • {remainingToday} remaining
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1 items-end pt-1">
            {scheduleTiers.map((tier) => {
              const isCurrent = tier.days.includes(rampDay) || (tier.days[0] === 15 && rampDay >= 15)
              const isPast = !isCurrent && tier.days[tier.days.length - 1] < rampDay

              return (
                <div key={tier.label} className="flex flex-col items-center gap-1 group">
                  <div
                    className={`w-full h-8 rounded-md flex items-center justify-center text-[9px] font-mono font-bold transition-all ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/50'
                        : isPast
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                    }`}
                    title={`${tier.label}: cap of ${tier.cap} emails/day`}
                  >
                    {tier.cap}
                  </div>
                  <span
                    className={`text-[8px] font-medium leading-none text-center ${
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

      {/* Health Indicators */}
      <div className="pt-3 border-t border-slate-100 space-y-1.5 mt-2">
        <span className="text-[11px] font-bold text-slate-700 block mb-1">
          Deliverability Indicators:
        </span>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Spam complaints</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${spamRate < 0.1 ? 'bg-[#6DC786]' : 'bg-[#E11D48]'}`} />
            {spamRate < 0.1 ? 'Low' : 'Elevated'} ({spamRate.toFixed(2)}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Bounce rate</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${bounceRate < 2 ? 'bg-[#6DC786]' : 'bg-[#E11D48]'}`} />
            {bounceRate < 2 ? 'Stable' : 'Elevated'} ({bounceRate.toFixed(1)}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Domain authentication</span>
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#3382F9]" />
            Verified (SPF/DKIM/DMARC)
          </span>
        </div>
      </div>
    </div>
  )
}
