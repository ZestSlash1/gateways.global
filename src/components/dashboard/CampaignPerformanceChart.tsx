'use client'

import React, { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { ChevronDown } from 'lucide-react'
import { useCampaignStore, SEND_HISTORY_START } from '@/lib/campaign-store'
import type { SendStat } from '@/lib/supabase'

/**
 * One bar per UTC day for the last N days, from send_stats (one row per day
 * with sends; days without a row are 0). It used to take the last N *rows*,
 * so old days with sends showed up as "last 7 days", and it drew click/bounce
 * rates (%) on the same axis as counts.
 */
export function buildDailySendSeries(rows: SendStat[], days: number, now: Date = new Date()) {
  const byDay = new Map<string, { sent: number; bounced: number }>()
  for (const r of rows) {
    const day = r.created_at.slice(0, 10)
    const prev = byDay.get(day) || { sent: 0, bounced: 0 }
    byDay.set(day, { sent: prev.sent + (r.sent_count || 0), bounced: prev.bounced + (r.bounced_count || 0) })
  }
  const series: Array<{ day: string; date: string; sent: number; bounced: number; recorded: boolean }> = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 3600 * 1000)
    const day = d.toISOString().slice(0, 10)
    const v = byDay.get(day) || { sent: 0, bounced: 0 }
    series.push({
      day,
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      sent: v.sent - v.bounced,
      bounced: v.bounced,
      recorded: day >= SEND_HISTORY_START,
    })
  }
  return series
}

export function CampaignPerformanceChart() {
  const [timeRange, setTimeRange] = useState<'7' | '30'>('7')
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const sendStatsRows = useCampaignStore((state) => state.sendStatsRows)

  const data = useMemo(
    () => buildDailySendSeries(sendStatsRows, timeRange === '7' ? 7 : 30),
    [sendStatsRows, timeRange]
  )
  const total = data.reduce((sum, d) => sum + d.sent + d.bounced, 0)
  const unrecordedDays = data.filter((d) => !d.recorded).length

  return (
    <div className="dispatch-card p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">Daily Sends</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Campaign emails per UTC day, all campaigns. Bounced = rejected at send or bounced back later that day.
            {unrecordedDays > 0 && ` Days before ${SEND_HISTORY_START} weren't recorded.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#3382F9]" />
              <span>Accepted</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#BE123C]" />
              <span>Bounced</span>
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-1.5 px-3 py-1 bg-slate-100/80 hover:bg-slate-100 rounded-full text-xs font-semibold text-slate-700 border border-slate-200/60 transition-colors"
            >
              <span>{timeRange === '7' ? 'Last 7 days' : 'Last 30 days'}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {isDropdownOpen && (
              <div className="absolute right-0 mt-1 w-32 bg-white rounded-xl shadow-lg border border-slate-200/80 py-1 z-20">
                {(['7', '30'] as const).map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => {
                      setTimeRange(range)
                      setIsDropdownOpen(false)
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    Last {range} days
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="h-64 sm:h-72 w-full relative">
        {total === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <span className="px-3 py-1.5 rounded-full bg-white/90 border border-slate-200 text-xs font-semibold text-slate-500">
              No campaign sends in this period
            </span>
          </div>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-slate-100)" />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-slate-400)', fontSize: 11, fontWeight: 500 }}
              dy={10}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-slate-400)', fontSize: 11, fontWeight: 500 }}
              dx={-5}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-slate-100)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload || payload.length === 0) return null
                const row = payload[0].payload as (typeof data)[number]
                return (
                  <div className="bg-[#0A041A] text-white p-3 rounded-xl shadow-xl text-xs space-y-1 border border-white/10">
                    <div className="font-bold text-slate-200 border-b border-white/10 pb-1 mb-1">{label} (UTC)</div>
                    {row.recorded ? (
                      <>
                        <div className="flex justify-between gap-4 text-slate-300">
                          <span>Accepted</span>
                          <span className="font-bold text-white">{row.sent.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-slate-300">
                          <span>Bounced</span>
                          <span className="font-bold text-[#FB7185]">{row.bounced.toLocaleString()}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-300">Not recorded</div>
                    )}
                  </div>
                )
              }}
            />
            <Bar dataKey="sent" stackId="s" fill="#3382F9" radius={[0, 0, 0, 0]} />
            <Bar dataKey="bounced" stackId="s" fill="#BE123C" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
