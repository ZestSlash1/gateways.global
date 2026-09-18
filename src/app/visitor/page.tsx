'use client'

import React, { useEffect, useState } from 'react'
import { BlastTelemetry, type BlastTelemetryData } from '@/components/dashboard/BlastTelemetry'
import { VisitorReputationCard, type VisitorReputationData } from '@/components/dashboard/VisitorReputationCard'
import { Radio, Sparkles, RefreshCw } from 'lucide-react'

interface VisitorCampaignItem extends BlastTelemetryData {
  reputation?: VisitorReputationData
}

export default function VisitorPage() {
  const [campaigns, setCampaigns] = useState<VisitorCampaignItem[]>([])
  const [loading, setLoading] = useState(true)
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null)

  const fetchVisitorData = async () => {
    try {
      const res = await fetch('/api/visitor/campaigns')
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.campaigns)) {
          setCampaigns(data.campaigns)
        }
        setLastRefreshed(new Date().toLocaleTimeString())
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchVisitorData()
    // Poll telemetry every 4 seconds while visitor is viewing the page
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchVisitorData()
      }
    }, 4000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
            Live Telemetry Monitor
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time outbound dispatch progress and infrastructure health for active blasts.
          </p>
        </div>

        {lastRefreshed && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono self-start sm:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Updated {lastRefreshed}</span>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && campaigns.length === 0 && (
        <div className="p-12 rounded-2xl bg-white/80 border border-slate-200/80 shadow-xs flex flex-col items-center justify-center text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-indigo-600 animate-spin" />
          <p className="text-xs font-medium text-slate-500">Connecting to telemetry stream...</p>
        </div>
      )}

      {/* Empty State: When No Blast Is Running */}
      {!loading && campaigns.length === 0 && (
        <div className="p-10 sm:p-16 rounded-2xl bg-white/80 border border-slate-200/80 shadow-xs flex flex-col items-center justify-center text-center space-y-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200/60">
            <Radio className="w-6 h-6 opacity-60" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-800">
              No Blast Currently Running
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              There are no outbound campaigns broadcasting right now. Live dispatch progress,
              delivery rates, and seed placement metrics will appear automatically as soon as a blast begins.
            </p>
          </div>
        </div>
      )}

      {/* Active Blasts Stream */}
      {campaigns.length > 0 && (
        <div className="space-y-6">
          {campaigns.map((camp) => (
            <div key={camp.id} className="space-y-4">
              {/* Telemetry Panel */}
              <BlastTelemetry campaign={camp} readOnly />

              {/* Scoped Infrastructure Reputation Panel */}
              <VisitorReputationCard reputation={camp.reputation} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
