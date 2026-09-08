'use client'

import { useCampaignStore } from '@/lib/campaign-store'
import { GoLiveButton } from '../settings/GoLiveButton'
import { SettingsSheet } from '../settings/SettingsSheet'
import {
  Globe,
  TrendingUp,
  Calendar,
  Layers,
  Sparkles,
} from 'lucide-react'

export function Topbar() {
  const { domain, rampDay, totalRampDays, isLive } = useCampaignStore()

  return (
    <header className="sticky top-0 z-20 w-full glass border-b border-white/40 px-6 py-3.5 backdrop-blur-md">
      <div className="flex items-center justify-between">
        {/* Left: Domain identity & Ramp status */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl glass-pill">
            <Globe className="w-3.5 h-3.5 text-indigo-600" />
            <span className="text-xs font-semibold text-slate-800">{domain}</span>
            <span className="text-[10px] text-slate-400 font-mono">US-EAST</span>
          </div>

          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl glass-pill">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-xs font-medium text-slate-700">
              Ramp Stage: <span className="font-semibold text-slate-900">Day {rampDay}</span> of {totalRampDays}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>Schedule: 40% Daily Growth</span>
          </div>
        </div>

        {/* Right: Actions, Go Live button, Settings */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  isLive ? 'bg-emerald-400' : 'bg-indigo-400'
                }`}
              />
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  isLive ? 'bg-emerald-500' : 'bg-indigo-600'
                }`}
              />
            </span>
            <span className="text-xs font-medium text-slate-600">
              {isLive ? 'Live Dispatch' : 'Warmup Mode'}
            </span>
          </div>

          <div className="h-4 w-[1px] bg-slate-200" />

          {/* Primary CTA: Go Live Button */}
          <GoLiveButton />

          {/* Settings Slide-over trigger */}
          <SettingsSheet />
        </div>
      </div>
    </header>
  )
}
