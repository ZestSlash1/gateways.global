'use client'

import React from 'react'
import Link from 'next/link'
import { Flame, ShieldCheck, MailWarning, ChevronRight } from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'

export function ActiveAutomationsCard() {
  const { totalWarmupCap, warmupRemainingToday, lastWarmupRun } = useCampaignStore()
  // Only the warmup job leaves a trace per run (its audit_log entries). The
  // other two run on server timers that record nothing unless they act, so
  // their schedule is shown, not a status.
  const lastRun = lastWarmupRun
    ? new Date(lastWarmupRun).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
    : null

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Active Automations
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Server jobs that change what gets sent.
          </p>
        </div>
        <Link
          href="/automations"
          className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          title="View All Automations"
        >
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Real Automation Engines List */}
      <div className="space-y-3 mb-4">
        {/* 1. Adaptive Warmup Engine */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#F79009] flex items-center justify-center shrink-0 border border-amber-200/50">
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">
                Adaptive Warmup Engine
              </h4>
              <p className="text-[10px] text-slate-500">
                {totalWarmupCap} sends/day across sending mailboxes ({warmupRemainingToday} left today).{' '}
                {lastRun ? `Last run ${lastRun}.` : 'No run recorded yet.'}
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
            00:05 UTC
          </span>
        </div>

        {/* 2. Real-Time Bounce & Reputation Guard */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/50">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">
                Bounce Circuit Breaker
              </h4>
              <p className="text-[10px] text-slate-500">
                Pauses a campaign whose bounces pass 2%
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
            Every 15 min
          </span>
        </div>

        {/* 3. Bounce scanner (replaces an "Inbound Phone Bridge" that doesn't exist) */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EBF3FE] text-[#3382F9] flex items-center justify-center shrink-0 border border-[#3382F9]/20">
              <MailWarning className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">Bounce Scanner</h4>
              <p className="text-[10px] text-slate-500">Reads returned mail in every mailbox, suppresses hard bounces</p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
            Every 15 min
          </span>
        </div>
      </div>

      {/* Primary Dark Pill Button */}
      <Link
        href="/automations"
        className="w-full block py-2.5 px-4 text-center dispatch-pill-dark text-xs font-semibold tracking-wide"
      >
        Manage Automations
      </Link>
    </div>
  )
}

