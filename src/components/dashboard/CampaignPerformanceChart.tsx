'use client'

import React, { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { Maximize2, ChevronDown } from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'

export function CampaignPerformanceChart() {
  const [timeRange, setTimeRange] = useState<'7' | '30'>('7')
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const sendStatsRows = useCampaignStore((state) => state.sendStatsRows)

  const data = useMemo(() => {
    const windowSize = timeRange === '7' ? 7 : 30
    return sendStatsRows.slice(-windowSize).map((row) => ({
      date: new Date(row.created_at).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      }),
      sent: row.sent_count,
      clickRate: row.delivered_count
        ? Math.round((row.clicked_count / row.delivered_count) * 1000) / 10
        : 0,
      bounceRate: row.sent_count
        ? Math.round((row.bounced_count / row.sent_count) * 1000) / 10
        : 0,
    }))
  }, [sendStatsRows, timeRange])

  return (
    <div className="dispatch-card p-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Campaign Performance
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Monitor how your latest sends are performing in real time.
          </p>
        </div>

        {/* Right Legend & Filter Controls */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {/* Legend */}
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#3382F9]" />
              <span>Sent</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#F79009]" />
              <span>Click Rate</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0A041A]" />
              <span>Bounce Rate</span>
            </div>
          </div>

          {/* Time Filter Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-1.5 px-3 py-1 bg-slate-100/80 hover:bg-slate-100 rounded-full text-xs font-semibold text-slate-700 border border-slate-200/60 transition-colors"
            >
              <span>{timeRange === '7' ? 'Last 07 days' : 'Last 30 days'}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {isDropdownOpen && (
              <div className="absolute right-0 mt-1 w-32 bg-white rounded-xl shadow-lg border border-slate-200/80 py-1 z-20">
                <button
                  type="button"
                  onClick={() => {
                    setTimeRange('7')
                    setIsDropdownOpen(false)
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Last 07 days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimeRange('30')
                    setIsDropdownOpen(false)
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Last 30 days
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            title="Expand Chart"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="h-64 sm:h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#F1F5F9"
            />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 500 }}
              dy={10}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#94A3B8', fontSize: 11, fontWeight: 500 }}
              tickFormatter={(v) => (v === 0 ? '0' : `${v / 1000}k`)}
              dx={-5}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="bg-[#0A041A] text-white p-3 rounded-xl shadow-xl text-xs space-y-1 border border-white/10">
                      <div className="font-bold text-slate-200 border-b border-white/10 pb-1 mb-1">
                        {label}
                      </div>
                      <div className="flex items-center justify-between gap-4 text-slate-300">
                        <span className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#3382F9]" /> Sent:
                        </span>
                        <span className="font-bold text-white">
                          {payload[0]?.value?.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-slate-300">
                        <span className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#F79009]" /> Click Rate:
                        </span>
                        <span className="font-bold text-white">
                          {payload[1]?.value}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-slate-300">
                        <span className="flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#BE123C]" /> Bounce Rate:
                        </span>
                        <span className="font-bold text-[#FB7185]">
                          {payload[2]?.value}%
                        </span>
                      </div>
                    </div>
                  )
                }
                return null
              }}
            />
            {/* Sent Volume Line */}
            <Line
              type="monotone"
              dataKey="sent"
              stroke="#3382F9"
              strokeWidth={2.5}
              dot={{ r: 3, fill: '#3382F9', strokeWidth: 2, stroke: '#FFFFFF' }}
              activeDot={{ r: 5, strokeWidth: 0 }}
            />
            {/* Click Rate Scaled Line */}
            <Line
              type="monotone"
              dataKey="clickRate"
              stroke="#F79009"
              strokeWidth={2}
              dot={{ r: 2.5, fill: '#F79009', strokeWidth: 1.5, stroke: '#FFFFFF' }}
            />
            {/* Bounce Rate Indicator Line */}
            <Line
              type="monotone"
              dataKey="bounceRate"
              stroke="#0A041A"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
