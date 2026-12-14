'use client'

import React from 'react'
import Link from 'next/link'
import { Calendar, Maximize2, MoreVertical, Sparkles, Send, Clock } from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'

export function ScheduleTimeline() {
  const { campaigns } = useCampaignStore()

  // Sending "days" (warmup caps, send_stats) are UTC days.
  const todayStr = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })

  return (
    <div className="dispatch-card p-5 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Recent Campaigns
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              The 3 newest campaigns. There is no scheduler: a campaign sends when started.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100/80 border border-slate-200/60 text-xs font-semibold text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{todayStr} (UTC)</span>
            </div>

            <Link
              href="/campaigns"
              className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
              title="View All Campaigns"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Timeline Events Stack */}
        <div className="space-y-2.5">
          {campaigns.length === 0 ? (
            <div className="py-7 px-4 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2">
                <Send className="w-4 h-4" />
              </div>
              <h4 className="text-xs font-bold text-slate-800">No campaigns</h4>
              <p className="text-[11px] text-slate-500 max-w-xs mx-auto mt-1 mb-3">
                Nothing is queued to send.
              </p>
              <Link
                href="/campaigns/new"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A041A] text-white text-xs font-semibold hover:bg-[#1A1230] transition-colors"
              >
                <span>Create Campaign</span>
              </Link>
            </div>
          ) : (
            campaigns.slice(0, 3).map((c) => {
              const isCompleted = c.status === 'completed'
              const isRunning = c.status === 'running'

              return (
                <div
                  key={c.id}
                  className={`p-3 rounded-2xl border transition-colors flex items-center justify-between gap-3 group ${
                    isRunning
                      ? 'bg-[#EBF3FE] border-[#3382F9]/30'
                      : isCompleted
                      ? 'bg-emerald-50/40 border-emerald-200/60'
                      : 'bg-[#FEF4E6]/60 border-[#F79009]/25'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs text-white ${
                        isRunning ? 'bg-[#3382F9]' : isCompleted ? 'bg-emerald-600' : 'bg-[#F79009]'
                      }`}
                    >
                      {isRunning ? <Send className="w-4 h-4" /> : isCompleted ? <Sparkles className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/campaigns/${c.id}`}
                        className="font-bold text-xs text-slate-900 leading-tight block truncate hover:text-[#3382F9]"
                      >
                        {c.name}
                      </Link>
                      <p className="text-[10px] font-medium text-slate-500 truncate">
                        {c.totalLeads} leads • {c.sentCount} sent • <span className="capitalize font-semibold">{c.status}</span>
                      </p>
                    </div>
                  </div>

                  <Link
                    href={`/campaigns/${c.id}`}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-white/60"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

