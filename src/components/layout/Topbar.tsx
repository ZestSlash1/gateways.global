'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCampaignStore } from '@/lib/campaign-store'
import { GoLiveButton } from '../settings/GoLiveButton'
import { SettingsSheet } from '../settings/SettingsSheet'
import { MobileDrawer } from './Sidebar'
import {
  Globe,
  TrendingUp,
  Calendar,
  Rocket,
  Menu,
} from 'lucide-react'

export function Topbar() {
  const router = useRouter()
  const { domain, rampDay, totalRampDays, isLive, setBlastModalOpen } = useCampaignStore()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const handleNewBlast = () => {
    setBlastModalOpen(true)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('conduit:open-blast-studio'))
    }
    router.push('/campaigns?blast=new')
  }

  return (
    <>
      <header className="sticky top-0 z-20 w-full glass border-b border-white/40 px-4 sm:px-6 lg:px-8 py-3.5 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Mobile hamburger trigger, Domain identity & Ramp status */}
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            {/* Mobile Menu Button (< 1024px) */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl glass hover:bg-white/80 transition-colors text-slate-700 hover:text-slate-900 border border-white/60 shadow-xs flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Open Navigation Menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Active Domain */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl glass-pill shrink-0">
              <Globe className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 truncate">{domain}</span>
              <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">US-EAST</span>
            </div>

            {/* Ramp Stage */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl glass-pill">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                Ramp Stage: <span className="font-semibold text-slate-900">Day {rampDay}</span> of {totalRampDays}
              </span>
            </div>

            {/* Schedule Info */}
            <div className="hidden xl:flex items-center gap-1.5 text-xs text-slate-500 font-medium whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Schedule: 40% Daily Growth</span>
            </div>
          </div>

          {/* Right: Actions, New Blast CTA, Live status, Go Live button, Settings */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Live Dispatch Indicator */}
            <div className="flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-lg">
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
              <span className="hidden md:inline text-xs font-medium text-slate-600 whitespace-nowrap">
                {isLive ? 'Live Dispatch' : 'Warmup Mode'}
              </span>
            </div>

            {/* Glowing "New Blast" CTA Button */}
            <button
              type="button"
              onClick={handleNewBlast}
              className="relative group overflow-hidden px-3 sm:px-3.5 py-1.5 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 text-white text-xs font-semibold shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 flex items-center gap-1.5 cursor-pointer border border-indigo-400/30 shrink-0"
            >
              <span className="absolute inset-0 bg-white/20 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 ease-out" />
              <Rocket className="w-3.5 h-3.5 text-indigo-200 group-hover:text-white transition-colors animate-pulse" />
              <span className="tracking-wide hidden sm:inline">New Blast</span>
              <span className="tracking-wide sm:hidden">Blast</span>
            </button>

            <div className="h-4 w-[1px] bg-slate-200 hidden sm:block" />

            {/* Primary CTA: Go Live Button */}
            <div className="hidden sm:block">
              <GoLiveButton />
            </div>

            {/* Settings Slide-over trigger */}
            <SettingsSheet />
          </div>
        </div>
      </header>

      {/* Mobile Slide-out Drawer */}
      <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
    </>
  )
}
