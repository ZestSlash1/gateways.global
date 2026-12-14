'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import {
  BarChart3,
  ShieldCheck,
  AlertTriangle,
  ArrowUpRight,
  Download,
  Mail,
  MousePointerClick,
} from 'lucide-react'
import { useCampaignStore, SEND_HISTORY_START } from '@/lib/campaign-store'
import { buildDailySendSeries } from '@/components/dashboard/CampaignPerformanceChart'

export default function AnalyticsPage() {
  const [timeRange, setTimeRange] = useState<'7' | '14' | '30'>('14')
  const { campaigns, sendStatsRows, loadRealData } = useCampaignStore()

  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  const dailyData = useMemo(() => {
    const days = Number(timeRange)
    return buildDailySendSeries(sendStatsRows, days)
  }, [sendStatsRows, timeRange])

  const totalSent = useMemo(() => {
    return dailyData.reduce((acc, d) => acc + d.sent + d.bounced, 0)
  }, [dailyData])

  const totalAccepted = useMemo(() => {
    return dailyData.reduce((acc, d) => acc + d.sent, 0)
  }, [dailyData])

  const totalBounced = useMemo(() => {
    return dailyData.reduce((acc, d) => acc + d.bounced, 0)
  }, [dailyData])

  const totalClicks = useMemo(() => {
    return campaigns.reduce((acc, c) => acc + (c.clickedCount ?? c.repliedCount ?? 0), 0)
  }, [campaigns])

  const acceptedRate = useMemo(() => {
    if (totalSent === 0) return 0
    return Math.round((totalAccepted / totalSent) * 1000) / 10
  }, [totalSent, totalAccepted])

  const bounceRate = useMemo(() => {
    if (totalSent === 0) return 0
    return Math.round((totalBounced / totalSent) * 1000) / 10
  }, [totalSent, totalBounced])

  const deliverabilityDonutData = useMemo(() => {
    if (totalSent === 0) return []
    return [
      { name: 'Accepted', value: acceptedRate, count: totalAccepted, color: '#3382F9' },
      { name: 'Bounced', value: bounceRate, count: totalBounced, color: '#BE123C' },
    ]
  }, [totalSent, acceptedRate, bounceRate, totalAccepted, totalBounced])

  const unrecordedDays = dailyData.filter((d) => !d.recorded).length

  const handleExportCsv = () => {
    const headers = [
      'Campaign ID',
      'Campaign Name',
      'Domain',
      'Status',
      'Total Leads',
      'Sent Count',
      'Delivered Count',
      'Opened Count',
      'Clicked Count',
      'Bounced Count',
      'Created At',
    ]

    const rows = campaigns.map((c) => [
      c.id,
      `"${c.name.replace(/"/g, '""')}"`,
      c.domain,
      c.status,
      c.totalLeads.toString(),
      c.sentCount.toString(),
      c.deliveredCount.toString(),
      c.openedCount.toString(),
      (c.clickedCount ?? c.repliedCount ?? 0).toString(),
      c.bouncedCount.toString(),
      c.createdAt,
    ])

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `conduit-analytics-${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-[#0A041A] text-white shadow-xs">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Deliverability & Send Telemetry
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Daily send volume, deliverability (accepted vs bounced), and link engagement across all campaigns.
              </p>
            </div>
          </div>
        </div>

        {/* Date Filter & Export Button */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200/80 shadow-xs">
            {(['7', '14', '30'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTimeRange(r)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  timeRange === r
                    ? 'bg-[#0A041A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {r}D
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Export Report</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Total Outbound Sends</span>
            <Mail className="w-4 h-4 text-[#3382F9]" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalSent.toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
            <span>{totalSent > 0 ? `${totalSent.toLocaleString()} sent in last ${timeRange} days` : 'No sends in period'}</span>
          </div>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Accepted Rate</span>
            <ShieldCheck className="w-4 h-4 text-[#3382F9]" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalSent > 0 ? `${acceptedRate.toFixed(1)}%` : '—'}
            </div>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            {totalSent > 0
              ? `${totalAccepted.toLocaleString()} accepted by recipient MTAs`
              : 'Awaiting first campaign send'}
          </span>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Bounce Rate</span>
            <AlertTriangle className="w-4 h-4 text-danger-strong" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalSent > 0 ? `${bounceRate.toFixed(1)}%` : '—'}
            </div>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            {totalSent > 0
              ? `${totalBounced.toLocaleString()} bounced (${bounceRate.toFixed(1)}%)`
              : 'Clean (0 bounces)'}
          </span>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Link Clicks</span>
            <MousePointerClick className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalClicks.toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
            <span>
              {totalSent > 0 && totalClicks > 0
                ? `${((totalClicks / totalSent) * 100).toFixed(1)}% CTR across campaigns`
                : 'Tracked on unsubscribe/custom links'}
            </span>
          </div>
        </div>
      </div>

      {/* Row 1: Deliverability Breakdown & Daily Send Volume */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deliverability Breakdown Card (4 cols) */}
        <div className="lg:col-span-4 dispatch-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Deliverability Breakdown
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Accepted vs bounced distribution
              </p>
            </div>
            {totalSent > 0 && (
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                {acceptedRate.toFixed(1)}% Accepted
              </span>
            )}
          </div>

          {totalSent === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center p-6 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <Mail className="w-5 h-5 text-slate-400 mb-2" />
              <div className="text-xs font-bold text-slate-700">No Send Telemetry Yet</div>
              <p className="text-[11px] text-slate-400 mt-1">
                Accepted vs bounced distribution will display once campaign sends occur.
              </p>
            </div>
          ) : (
            <>
              {/* Donut Chart */}
              <div className="h-44 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={deliverabilityDonutData}
                      innerRadius={52}
                      outerRadius={72}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {deliverabilityDonutData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [`${val}%`, 'Rate']}
                      contentStyle={{
                        backgroundColor: '#0A041A',
                        borderRadius: '12px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '11px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Centered Donut Value */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xl font-black text-slate-900">{acceptedRate.toFixed(1)}%</span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Accepted
                  </span>
                </div>
              </div>

              {/* Breakdown bars with counts */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                {deliverabilityDonutData.map((d) => (
                  <div key={d.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        <span className="font-semibold text-slate-700">{d.name}</span>
                      </div>
                      <div className="font-mono text-xs">
                        <span className="font-bold text-slate-900">{d.value}%</span>
                        <span className="text-slate-400 text-[11px] ml-1">({d.count.toLocaleString()})</span>
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, d.value)}%`, backgroundColor: d.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Daily Outbound Volume Chart (8 cols) */}
        <div className="lg:col-span-8 dispatch-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Daily Outbound Volume
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Campaign emails per UTC day. Bounced = rejected at send or bounced back.
                {unrecordedDays > 0 && ` Days before ${SEND_HISTORY_START} were not recorded.`}
              </p>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3382F9]" />
                <span>Accepted</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#BE123C]" />
                <span>Bounced</span>
              </div>
            </div>
          </div>

          {/* Bar Chart or Empty State */}
          <div className="h-72 w-full flex items-center justify-center relative">
            {totalSent === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-slate-200 rounded-2xl w-full h-full bg-slate-50/50">
                <div className="p-3 rounded-full bg-indigo-50 text-indigo-600 mb-2">
                  <Mail className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-bold text-slate-800">No Outbound Telemetry Recorded Yet</h4>
                <p className="text-[11px] text-slate-500 max-w-sm mt-1">
                  Once campaigns are dispatched via Mailcow, daily delivery volume and bounce rates will chart here automatically.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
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
                      const row = payload[0].payload as (typeof dailyData)[number]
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
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
