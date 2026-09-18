'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { useAnimatedNumber } from '@/lib/hooks/useAnimatedNumber'
import {
  Zap,
  Clock,
  Radio,
  CheckCircle2,
  Inbox,
  Radio as AntennaIcon,
} from 'lucide-react'

export interface BlastTelemetryData {
  id: string
  name: string
  domain: string
  status: 'running' | 'paused' | 'completed' | 'draft'
  totalLeads: number
  sentCount: number
  deliveredCount: number
  openedCount: number
  repliedCount: number
  bouncedCount?: number
  inboxPlacement?: {
    percentage: number | null
    totalInbox: number
    totalChecked: number
    displayString: string
    status: string
  }
}

export interface BlastTelemetryProps {
  campaign: BlastTelemetryData
  readOnly?: boolean
  className?: string
}

export function BlastTelemetry({
  campaign,
  readOnly = false,
  className = '',
}: BlastTelemetryProps) {
  const animatedSentCount = useAnimatedNumber(campaign.sentCount ?? 0)
  const animatedDeliveredCount = useAnimatedNumber(campaign.deliveredCount ?? 0)

  const isRunning = campaign.status === 'running'
  const isPaused = campaign.status === 'paused'

  const progressPercent =
    campaign.totalLeads > 0
      ? Math.min(100, Math.round((campaign.sentCount / campaign.totalLeads) * 100))
      : 0

  // Speed estimation
  const speedMsgsMin = isRunning ? 45 : 0
  const remainingLeads = Math.max(0, campaign.totalLeads - campaign.sentCount)
  const etaMinutes = speedMsgsMin > 0 ? Math.ceil(remainingLeads / speedMsgsMin) : 0
  const etaString = !isRunning
    ? 'Paused'
    : etaMinutes <= 0
    ? 'Completing...'
    : etaMinutes >= 60
    ? `~${Math.floor(etaMinutes / 60)}h ${etaMinutes % 60}m`
    : `~${etaMinutes}m remaining`

  const placementText = campaign.inboxPlacement?.displayString || 'Pending'

  return (
    <Card
      className={`card-opaque relative overflow-hidden rounded-2xl p-5 border border-[#3382F9]/20 shadow-sm ${className}`}
    >
      <div className="space-y-4">
        {/* Header Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-xs ${
                isRunning
                  ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-emerald-500/20 animate-pulse'
                  : 'bg-gradient-to-tr from-amber-500 to-orange-400 shadow-amber-500/20'
              }`}
            >
              <AntennaIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  {campaign.name}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${
                    isRunning
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isRunning ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'
                    }`}
                  />
                  {isRunning ? 'BROADCASTING LIVE' : 'PAUSED'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">
                Sending Domain: {campaign.domain}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-right">
            <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100/80 px-2.5 py-1 rounded-lg">
              {progressPercent}% COMPLETE
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">
              Dispatched{' '}
              <span className="font-mono font-bold text-slate-900 inline-block">
                {animatedSentCount.toLocaleString()}
              </span>{' '}
              of{' '}
              <span className="font-mono font-bold text-slate-900">
                {campaign.totalLeads.toLocaleString()}
              </span>{' '}
              leads
            </span>
            <span className="text-[11px] font-mono text-slate-500 font-medium">
              {remainingLeads.toLocaleString()} remaining
            </span>
          </div>

          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200/60 p-0.5 flex">
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${
                isRunning
                  ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 shadow-xs'
                  : 'bg-gradient-to-r from-amber-400 to-orange-500'
              }`}
              style={{ width: `${Math.max(1, progressPercent)}%` }}
            />
          </div>
        </div>

        {/* Telemetry Metric Cards Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-1 text-xs">
          {/* Speed */}
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
            <Zap className="w-4 h-4 text-[#3382F9] shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                Speed
              </span>
              <span className="font-mono font-bold text-slate-800">
                {isRunning ? `~${speedMsgsMin} msgs/min` : '0 msgs/min'}
              </span>
            </div>
          </div>

          {/* ETA */}
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                ETA
              </span>
              <span className="font-mono font-bold text-slate-800">{etaString}</span>
            </div>
          </div>

          {/* Delivered */}
          <div
            className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60"
            title="Messages accepted by recipient servers without hard bouncing"
          >
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                Delivered
              </span>
              <span className="font-mono font-bold text-slate-800 inline-block">
                {animatedDeliveredCount.toLocaleString()} (
                {campaign.sentCount > 0
                  ? Math.round((campaign.deliveredCount / campaign.sentCount) * 1000) / 10
                  : 100}
                %)
              </span>
            </div>
          </div>

          {/* Real Inbox Placement (seed test) */}
          <div
            className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60"
            title="Folder placement verified across active seed accounts (Gmail, Outlook, Yahoo)"
          >
            <Inbox className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                Inbox Placement (seed test)
              </span>
              <span
                className="font-mono font-bold text-slate-800 inline-block truncate max-w-[130px]"
                title={placementText}
              >
                {placementText}
              </span>
            </div>
          </div>

          {/* Opens / Replies */}
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
            <Radio className="w-4 h-4 text-violet-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                Opens / Replies
              </span>
              <span className="font-mono font-bold text-slate-800">
                {campaign.openedCount} / {campaign.repliedCount}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}
