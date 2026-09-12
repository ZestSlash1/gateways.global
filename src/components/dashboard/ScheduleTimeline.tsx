'use client'

import React from 'react'
import { Calendar, Maximize2, MoreVertical, Sparkles, Send } from 'lucide-react'

export function ScheduleTimeline() {
  const timeSlots = ['07:00', '7:15', '7:30', '7:45', '8:00', '8:15', '8:30']

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Schedule Campaign
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            See your schedule campaign timeline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100/80 border border-slate-200/60 text-xs font-semibold text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>7 Feb 2026 - 10 Feb 2026</span>
          </div>

          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Horizontal Time Ruler */}
      <div className="pt-2 pb-3 border-b border-slate-100 overflow-x-auto">
        <div className="min-w-[420px] flex justify-between text-[10px] font-semibold text-slate-400 px-2">
          {timeSlots.map((slot) => (
            <div key={slot} className="flex flex-col items-center gap-1">
              <span>{slot}</span>
              <div className="w-0.5 h-2 bg-slate-200" />
            </div>
          ))}
        </div>
      </div>

      {/* Timeline Events Stack */}
      <div className="mt-3 space-y-2.5">
        {/* Today Marker */}
        <div className="flex items-center gap-2 text-[10px] font-bold text-[#3382F9] uppercase tracking-wider">
          <span>Today</span>
          <div className="flex-1 border-t border-dashed border-[#3382F9]/40" />
        </div>

        {/* Event 1: Winter Sale Launch */}
        <div className="p-3 rounded-2xl bg-[#EBF3FE] border border-[#3382F9]/20 flex items-center justify-between gap-3 group hover:border-[#3382F9]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#3382F9] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900 leading-tight">
                Winter Sale Launch
              </h4>
              <p className="text-[10px] font-medium text-slate-500">
                07:00 – 11:00 AM • <span className="text-[#3382F9]">Direct Callback Ready</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-white/50"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Sun 8 February Marker */}
        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider pt-1">
          Sun 8 February
        </div>

        {/* Event 2: New Arrivals Announcement */}
        <div className="p-3 rounded-2xl bg-[#FEF4E6] border border-[#F79009]/20 flex items-center justify-between gap-3 group hover:border-[#F79009]/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#F79009] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-bold text-xs text-slate-900 leading-tight">
                New Arrivals Announcement
              </h4>
              <p className="text-[10px] font-medium text-slate-500">
                08:00 – 12:00 AM • Automated Blast
              </p>
            </div>
          </div>
          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-white/50"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
