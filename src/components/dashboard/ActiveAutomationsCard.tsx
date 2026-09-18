'use client'

import React from 'react'
import Link from 'next/link'
import { Flame, ShieldCheck, PhoneCall, ChevronRight } from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'

export function ActiveAutomationsCard() {
  const { rampDay, totalWarmupCap, warmupRemainingToday } = useCampaignStore()

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Active Automations
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Automated journeys & safety daemons working 24/7.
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
                <span className="font-semibold text-[#F79009]">Day {rampDay}</span> • {totalWarmupCap} daily cap ({warmupRemainingToday} left)
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Active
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
                <span className="font-semibold text-emerald-600">&lt;2.0%</span> auto-halt protection
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Armed
          </span>
        </div>

        {/* 3. Inbound Telephone Bridge */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EBF3FE] text-[#3382F9] flex items-center justify-center shrink-0 border border-[#3382F9]/20">
              <PhoneCall className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">
                Inbound Phone Bridge
              </h4>
              <p className="text-[10px] text-slate-500">
                <span className="font-semibold text-[#3382F9]">DID Live</span> • Instant callback routing
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Listening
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

