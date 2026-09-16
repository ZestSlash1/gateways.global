'use client'

import React from 'react'
import { MoreVertical, ShieldCheck } from 'lucide-react'

interface DeliverabilityCardProps {
  score?: number
  spamRate?: number
  bounceRate?: number
}

export function DeliverabilityCard({ score = 0, spamRate = 0, bounceRate = 0 }: DeliverabilityCardProps) {
  return (
    <div className="dispatch-card p-5 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Deliverability Score
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Your inbox placement is healthy.
            </p>
          </div>
          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>

        {/* Score Display */}
        <div className="flex items-baseline gap-1.5 my-2">
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {score}/100
          </span>
          <span className="text-xs font-semibold text-slate-500">Placement</span>
        </div>

        {/* Segmented Placement Bar */}
        <div className="my-3">
          <div className="h-4 w-full bg-slate-100 rounded-lg p-0.5 flex overflow-hidden border border-slate-200/60">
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
              {score >= 60 ? 'Healthy Inbox' : score > 0 ? 'At Risk' : 'No Data'} ({score})
            </span>
            <span>Target (100)</span>
          </div>
        </div>
      </div>

      {/* Health Indicators */}
      <div className="pt-3 border-t border-slate-100 space-y-1.5">
        <span className="text-[11px] font-bold text-slate-700 block mb-1">
          Indicators:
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
