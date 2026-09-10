'use client'

import React from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useCampaignStore } from '@/lib/campaign-store'

const fallbackRampScheduleData = [
  { stage: 'Day 1', target: 500, delivered: 498, reputation: 99.8 },
  { stage: 'Day 2', target: 1000, delivered: 994, reputation: 99.6 },
  { stage: 'Day 3', target: 1800, delivered: 1785, reputation: 99.4 },
  { stage: 'Day 4', target: 2500, delivered: 2480, reputation: 99.2 },
  { stage: 'Day 5', target: 3500, delivered: null, reputation: 99.0 },
  { stage: 'Day 6', target: 5000, delivered: null, reputation: 99.0 },
  { stage: 'Day 8', target: 8000, delivered: null, reputation: 99.0 },
  { stage: 'Day 10', target: 12000, delivered: null, reputation: 98.9 },
  { stage: 'Day 12', target: 16000, delivered: null, reputation: 98.8 },
  { stage: 'Day 14', target: 20000, delivered: null, reputation: 98.8 },
]

export const RampChart = React.forwardRef<HTMLDivElement>((_, ref) => {
  const { sendStatsRows } = useCampaignStore()

  const rampScheduleData = sendStatsRows.length > 0
    ? sendStatsRows.map((row) => ({
        stage: new Date(row.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        target: row.sent_count,
        delivered: row.delivered_count,
        reputation: row.sent_count ? Math.round((row.delivered_count / row.sent_count) * 1000) / 10 : 100,
      }))
    : fallbackRampScheduleData

  return (
    <Card ref={ref} className="card-opaque p-6 rounded-2xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Volume Ramp Schedule
            </h3>
            <Badge variant="outline" className="text-[10px] bg-indigo-50 text-indigo-700 border-indigo-200">
              Stage 3 Active
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Progressive daily dispatch volume vs. mailbox reputation threshold.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
            <span className="text-slate-600">Target Ramp</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-slate-600">Delivered Volume</span>
          </div>
        </div>
      </div>

      <div className="h-[280px] w-full pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={rampScheduleData}
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
          >
            <defs>
              <linearGradient id="rampTarget" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6366f1" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="rampDelivered" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis
              dataKey="stage"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#64748b' }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || !payload.length) return null
                return (
                  <div className="rounded-xl bg-slate-900/95 p-3 text-white shadow-xl backdrop-blur-md border border-slate-700 text-xs">
                    <p className="font-semibold">{label}</p>
                    <div className="mt-1.5 space-y-1 font-mono">
                      <p className="text-indigo-300">
                        Target: {payload[0]?.value?.toLocaleString()} msgs
                      </p>
                      {payload[1]?.value != null && (
                        <p className="text-emerald-400">
                          Delivered: {payload[1].value.toLocaleString()} msgs
                        </p>
                      )}
                    </div>
                  </div>
                )
              }}
            />
            <Area
              type="monotone"
              dataKey="target"
              stroke="#6366f1"
              strokeWidth={2}
              strokeDasharray="4 4"
              fillOpacity={1}
              fill="url(#rampTarget)"
            />
            <Area
              type="monotone"
              dataKey="delivered"
              stroke="#10b981"
              strokeWidth={2.5}
              fillOpacity={1}
              fill="url(#rampDelivered)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
})

RampChart.displayName = 'RampChart'
