'use client'

import React from 'react'
import Link from 'next/link'
import { MoreVertical, MailCheck, GitFork } from 'lucide-react'

export function ActiveAutomationsCard() {
  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Active Automations
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Automated journeys working behind the scenes.
          </p>
        </div>
        <button
          type="button"
          className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {/* Journeys List */}
      <div className="space-y-3 mb-4">
        {/* Welcome Series */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EBF3FE] text-[#3382F9] flex items-center justify-center shrink-0">
              <MailCheck className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">
                Welcome Series
              </h4>
              <p className="text-[10px] text-slate-500">
                <span className="font-semibold text-[#3382F9]">54%</span> / 3 step email
              </p>
            </div>
          </div>

          {/* Dual Bar Graphic */}
          <div className="flex items-end gap-1 h-8">
            <div className="w-6 h-8 bg-slate-200/60 rounded-md relative overflow-hidden">
              <div
                className="absolute bottom-0 inset-x-0 bg-[#3382F9] rounded-md transition-all duration-500 flex items-center justify-center"
                style={{ height: '54%' }}
              >
                <span className="text-[8px] font-bold text-white">54%</span>
              </div>
            </div>
            <div className="w-4 h-8 bg-slate-100 rounded-md border border-dashed border-slate-200" />
          </div>
        </div>

        {/* Re-Engagement Flow */}
        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FEF4E6] text-[#F79009] flex items-center justify-center shrink-0">
              <GitFork className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900">
                Re-Engagement Flow
              </h4>
              <p className="text-[10px] text-slate-500">
                <span className="font-semibold text-[#F79009]">27%</span> / open rate
              </p>
            </div>
          </div>

          {/* Dual Bar Graphic */}
          <div className="flex items-end gap-1 h-8">
            <div className="w-6 h-8 bg-slate-200/60 rounded-md relative overflow-hidden">
              <div
                className="absolute bottom-0 inset-x-0 bg-[#F79009] rounded-md transition-all duration-500 flex items-center justify-center"
                style={{ height: '27%' }}
              >
                <span className="text-[8px] font-bold text-white">27%</span>
              </div>
            </div>
            <div className="w-4 h-8 bg-slate-100 rounded-md border border-dashed border-slate-200" />
          </div>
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
