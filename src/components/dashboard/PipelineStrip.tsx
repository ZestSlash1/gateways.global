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
} from 'lucide-react'

export const PipelineStrip = React.forwardRef<HTMLDivElement>((_, ref) => {
  const { isLive } = useCampaignStore()

  const pipelineNodes = [
    {
      id: 'dns',
      name: 'DNS Auth',
      sub: 'SPF/DKIM/DMARC',
      icon: ShieldCheck,
      status: 'verified',
    },
    {
      id: 'warmup',
      name: 'Warmup Pool',
      sub: '12 Seed Accounts',
      icon: Flame,
      status: 'ramping',
    },
    {
      id: 'sequencing',
      name: 'Sequencing',
      sub: 'Smart Throttling',
      icon: Cpu,
      status: 'active',
    },
    {
      id: 'dispatch',
      name: 'Dispatch Queue',
      sub: 'SMTP Distributed',
      icon: SendHorizontal,
      status: isLive ? 'streaming' : 'standby',
    },
    {
      id: 'analytics',
      name: 'Telemetry',
      sub: 'Supabase Sync',
      icon: Activity,
      status: 'online',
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
            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
              isLive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 animate-pulse'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {isLive ? 'FLOW ACTIVE' : 'STAGING READY'}
          </span>
        </div>
        <span className="text-xs text-slate-400">Zero-drop latency relay</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 relative">
        {pipelineNodes.map((node, index) => {
          const Icon = node.icon
          const isLast = index === pipelineNodes.length - 1

          return (
            <div key={node.id} className="relative flex flex-col items-center text-center">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center border transition-all duration-300 relative ${
                  isLive
                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-700 shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Icon className="w-5 h-5" />
                {isLive && (
                  <span className="absolute -top-1 -right-1 flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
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
                  {isLive && (
                    <div className="h-full bg-emerald-500 rounded-full animate-pulse w-full" />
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
