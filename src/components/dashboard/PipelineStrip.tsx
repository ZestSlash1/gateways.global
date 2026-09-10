'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  ShieldCheck,
  Flame,
  Cpu,
  SendHorizontal,
  Activity,
  CheckCircle2,
  Pause,
} from 'lucide-react'

export const PipelineStrip = React.forwardRef<HTMLDivElement>((_, ref) => {
  const { isLive, campaigns, activeCampaignId } = useCampaignStore()

  // Detect active running or paused blast
  const activeCandidate = activeCampaignId
    ? campaigns.find((c) => c.id === activeCampaignId)
    : null

  const activeCampaign =
    (activeCandidate &&
      (activeCandidate.status === 'running' || activeCandidate.status === 'paused'))
      ? activeCandidate
      : campaigns.find((c) => c.status === 'running') ||
        campaigns.find((c) => c.status === 'paused') ||
        null

  const isRunning = Boolean(activeCampaign && activeCampaign.status === 'running')
  const isPaused = Boolean(activeCampaign && activeCampaign.status === 'paused')
  const isEngaged = isLive || isRunning

  const pipelineNodes = [
    {
      id: 'dns',
      name: 'DNS Auth',
      sub: 'SPF / DKIM / DMARC',
      icon: ShieldCheck,
      statusText: '100% Passed',
      isActive: true,
      accent: 'emerald',
    },
    {
      id: 'warmup',
      name: 'Warmup Pool',
      sub: isRunning ? '12 Mailboxes Engaged' : '12 Seed Inboxes',
      icon: Flame,
      statusText: isRunning ? 'Active Dispatch' : 'Graduated Ramp',
      isActive: isEngaged,
      accent: 'amber',
    },
    {
      id: 'sequencing',
      name: 'Sequencing',
      sub: isRunning ? 'Dynamic Jitter Active' : 'Smart Throttling',
      icon: Cpu,
      statusText: isRunning ? 'Variable Timing' : 'Linear Stagger',
      isActive: isEngaged,
      accent: 'violet',
    },
    {
      id: 'dispatch',
      name: 'Dispatch Queue',
      sub: isRunning
        ? `${activeCampaign?.throttling?.maxPerHour || 180}/hr Flow`
        : isPaused
        ? 'Queue Suspended'
        : 'Standby Buffer',
      icon: isPaused ? Pause : SendHorizontal,
      statusText: isRunning ? 'Blasting Live' : isPaused ? 'Paused' : 'Standby',
      isActive: isRunning,
      isPaused,
      accent: 'emerald',
    },
    {
      id: 'analytics',
      name: 'Telemetry',
      sub: isRunning ? 'Real-Time Influx' : 'Supabase Sync',
      icon: Activity,
      statusText: isRunning ? 'Streaming Logs' : 'Zero-Drop Sync',
      isActive: isEngaged,
      accent: 'teal',
    },
  ]

  return (
    <Card ref={ref} className="card-opaque p-5 rounded-2xl">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Pipeline Architecture
          </span>
          <span
            className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border font-bold flex items-center gap-1.5 ${
              isRunning
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-xs'
                : isPaused
                ? 'bg-amber-50 text-amber-700 border-amber-300'
                : isLive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 animate-pulse'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {isRunning ? (
              <>
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                </span>
                BLASTING LIVE
              </>
            ) : isPaused ? (
              <>
                <Pause className="w-2.5 h-2.5 text-amber-600" />
                BLAST PAUSED
              </>
            ) : isLive ? (
              'FLOW ACTIVE'
            ) : (
              'STAGING READY'
            )}
          </span>
        </div>
        <span className="text-xs text-slate-400 hidden sm:inline">
          {isRunning ? 'Multi-tenant high throughput relay' : 'Zero-drop latency relay'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 relative">
        {pipelineNodes.map((node, index) => {
          const Icon = node.icon
          const isLast = index === pipelineNodes.length - 1

          return (
            <div key={node.id} className="relative flex flex-col items-center text-center">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center border transition-all duration-300 relative ${
                  node.isPaused
                    ? 'bg-amber-50 border-amber-300 text-amber-700 shadow-xs'
                    : node.isActive
                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-700 shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="w-5 h-5" />

                {/* Pulsing indicator on active nodes */}
                {node.isActive && !node.isPaused && (
                  <span className="absolute -top-1 -right-1 flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                  </span>
                )}

                {node.isPaused && (
                  <span className="absolute -top-1 -right-1 flex h-3 w-3">
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500" />
                  </span>
                )}
              </div>

              <div className="mt-2.5 space-y-0.5">
                <span className="text-xs font-bold text-slate-900 block">{node.name}</span>
                <span className="text-[10px] text-slate-500 block font-mono">{node.sub}</span>
              </div>

              {/* Animated connector between nodes */}
              {!isLast && (
                <div className="hidden sm:block absolute top-6 -right-1/2 w-full h-[2px] bg-slate-200 -z-0">
                  {isEngaged && (
                    <div
                      className={`h-full rounded-full w-full ${
                        isRunning
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400 animate-pulse'
                          : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
})

PipelineStrip.displayName = 'PipelineStrip'
