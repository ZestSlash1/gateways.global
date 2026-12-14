'use client'

import React, { useEffect, useState } from 'react'
import { BlastTelemetry, type BlastTelemetryData } from '@/components/dashboard/BlastTelemetry'
import { VisitorReputationCard } from '@/components/dashboard/VisitorReputationCard'
import type { VisitorReputationSummary } from '@/lib/server/reputation-service'
import { Radio, Sparkles, RefreshCw } from 'lucide-react'

interface VisitorCampaignItem extends BlastTelemetryData {
  reputation?: VisitorReputationSummary
}

export default function VisitorPage() {
  const [campaigns, setCampaigns] = useState<VisitorCampaignItem[]>([])
  const [loading, setLoading] = useState(true)
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null)
  // A failed or unauthorized request used to look exactly like "No Blast Currently Running".
  const [loadError, setLoadError] = useState<string | null>(null)

  const fetchVisitorData = async () => {
    try {
      const res = await fetch('/api/visitor/campaigns')
      const data = await res.json().catch(() => ({}))
      if (res.ok && Array.isArray(data.campaigns)) {
        setCampaigns(data.campaigns)
        setLoadError(null)
        setLastRefreshed(new Date().toLocaleTimeString())
      } else {
        setLoadError(data.error || `Couldn't load campaigns (HTTP ${res.status}).`)
      }
    } catch {
      setLoadError("Couldn't reach the server.")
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
            Progress and delivery health of running and paused campaigns (refreshes every few seconds).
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

      {loadError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {loadError}
        </div>
      )}

      {/* Empty State: When No Blast Is Running */}
      {!loading && !loadError && campaigns.length === 0 && (
        <div className="p-10 sm:p-16 rounded-2xl bg-white/80 border border-slate-200/80 shadow-xs flex flex-col items-center justify-center text-center space-y-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200/60">
            <Radio className="w-6 h-6 opacity-60" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-bold text-slate-800">
              No Blast Currently Running
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              No campaign is running or paused right now. Progress and delivery numbers appear here once one starts.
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
