'use client'

import React from 'react'
import Link from 'next/link'
import { ChevronRight, ArrowUpRight, ArrowDownRight } from 'lucide-react'

interface BehanceStatCardsProps {
  totalSent?: number
  openRate?: number
  newSubscribers?: number
}

export function BehanceStatCards({
  totalSent = 0,
  openRate = 0,
  newSubscribers = 0,
}: BehanceStatCardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* 1. Emails Sent Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between group">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">
            Emails Sent
          </span>
          <Link
            href="/campaigns"
            className="w-6 h-6 rounded-full bg-slate-100/70 hover:bg-[#3382F9] hover:text-white text-slate-400 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex items-end justify-between mt-4">
          <div>
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-0.5 rounded-full mb-1.5 border border-[#6DC786]/20">
              <ArrowUpRight className="w-3 h-3" />
              <span>{totalSent > 0 ? `${totalSent} sent` : 'Ready to send'}</span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {totalSent.toLocaleString()}
            </div>
          </div>

          {/* Right Visual: Semi-Circle Radial Arc */}
          <div className="relative flex items-center justify-center">
            <svg width="76" height="42" viewBox="0 0 76 42" className="overflow-visible">
              <path
                d="M 6 38 A 32 32 0 0 1 70 38"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                d="M 6 38 A 32 32 0 0 1 70 38"
                fill="none"
                stroke="#3382F9"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="100"
                strokeDashoffset={totalSent > 0 ? 28 : 100}
              />
            </svg>
            <span className="absolute bottom-0 text-[10px] font-bold text-slate-500">
              {totalSent > 0 ? `${totalSent}` : '0'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Open Rate Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between group">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">
            Open Rate
          </span>
          <Link
            href="/analytics"
            className="w-6 h-6 rounded-full bg-slate-100/70 hover:bg-[#3382F9] hover:text-white text-slate-400 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex items-end justify-between mt-4">
          <div>
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3382F9] bg-[#EBF3FE] px-2 py-0.5 rounded-full mb-1.5 border border-[#3382F9]/20">
              <ArrowUpRight className="w-3 h-3" />
              <span>{openRate > 0 ? `${openRate.toFixed(1)}%` : 'Direct TLS'}</span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {openRate.toFixed(1)}%
            </div>
          </div>

          {/* Right Visual: Mini Bar Chart with dynamic indicator */}
          <div className="flex flex-col items-center">
            <span className="px-1.5 py-0.5 rounded bg-[#FEF4E6] text-[#D97706] text-[9px] font-bold mb-1">
              {openRate.toFixed(1)}%
            </span>
            <div className="flex items-end gap-1.5 h-8">
              <div className="w-2.5 h-4 bg-[#FEE9CC] rounded-t-sm" />
              <div
                className="w-2.5 bg-[#F79009] rounded-t-sm transition-all"
                style={{ height: `${Math.max(4, Math.min(28, Math.round((openRate / 100) * 28)))}px` }}
              />
              <div className="w-2.5 h-3 bg-slate-200 rounded-t-sm" />
              <div className="w-2.5 h-5 bg-slate-200 rounded-t-sm" />
            </div>
          </div>
        </div>
      </div>

      {/* 3. New Subscribers Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between group">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">
            Audience Registry
          </span>
          <Link
            href="/leads"
            className="w-6 h-6 rounded-full bg-slate-100/70 hover:bg-[#3382F9] hover:text-white text-slate-400 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex items-end justify-between mt-4">
          <div>
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3382F9] bg-[#EBF3FE] px-2 py-0.5 rounded-full mb-1.5 border border-[#3382F9]/20">
              <ArrowUpRight className="w-3 h-3" />
              <span>{newSubscribers > 0 ? `${newSubscribers} contacts` : '0 contacts'}</span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {newSubscribers.toLocaleString()}
            </div>
          </div>

          {/* Right Visual: Progress Step Bar with dynamic marker */}
          <div className="flex flex-col items-center w-20">
            <span className="text-[9px] font-bold text-[#3382F9] mb-1">
              {newSubscribers > 0 ? `${newSubscribers}` : '0'}
            </span>
            <div className="w-full h-3 bg-slate-100 rounded-md p-0.5 border border-slate-200/80 relative flex items-center">
              <div
                className="h-full bg-[#3382F9] rounded-sm transition-all"
                style={{ width: `${Math.max(8, Math.min(100, newSubscribers > 0 ? (newSubscribers / 50) * 100 : 8))}%` }}
              />
              <div className="absolute right-3 w-0.5 h-4 bg-[#0A041A] rounded-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
