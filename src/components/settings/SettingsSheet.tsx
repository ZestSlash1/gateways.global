'use client'

import { useState } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { LiquidGlassWrapper } from '../layout/LiquidGlassWrapper'
import { useCampaignStore } from '@/lib/campaign-store'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Settings,
  Shield,
  Server,
  Zap,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react'

export function SettingsSheet() {
  const { domain, setDomain, rampDay, setRampDay, isLive, resetLaunch } = useCampaignStore()
  const [domainInput, setDomainInput] = useState(domain)
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    setDomain(domainInput)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <Sheet>
      <SheetTrigger
        render={
          <button
            className="p-2 rounded-xl glass hover:bg-white/80 transition-colors text-slate-600 hover:text-slate-900 border border-white/60 shadow-sm"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        }
      />
      <SheetContent className="w-full sm:max-w-md p-0 overflow-hidden bg-transparent border-0 shadow-none">
        <LiquidGlassWrapper
          cornerRadius={0}
          blurAmount={0.15}
          saturation={180}
          elasticity={0.2}
          displacementScale={65}
          className="h-full w-full p-6 glass-sheet flex flex-col justify-between overflow-y-auto"
        >
          <div className="flex flex-col gap-6">
            <SheetHeader className="text-left space-y-1">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <SheetTitle className="text-lg font-semibold text-slate-900">
                    Infrastructure Settings
                  </SheetTitle>
                  <SheetDescription className="text-xs text-slate-500">
                    Configure domains, dispatch orchestration, and ramp protocols.
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <Separator className="bg-slate-200/60" />

            {/* Domain Configuration */}
            <div className="space-y-3">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Active Sending Domain</span>
                <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                  DNS Verified
                </Badge>
              </label>
              <div className="flex gap-2">
                <Input
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="e.g. conduit.send"
                  className="text-xs bg-white/70 border-white/60 focus-visible:ring-indigo-500"
                />
                <button
                  onClick={handleSave}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors shrink-0 shadow-sm"
                >
                  {saved ? 'Saved!' : 'Update'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                All DKIM selector records and SPF lookup budgets map to this authority.
              </p>
            </div>

            <Separator className="bg-slate-200/60" />

            {/* Ramp Day Schedule */}
            <div className="space-y-3">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Ramp Schedule Progress</span>
                <span className="text-xs text-indigo-600 font-mono font-bold">
                  Day {rampDay} of 14
                </span>
              </label>
              <input
                type="range"
                min={1}
                max={14}
                value={rampDay}
                onChange={(e) => setRampDay(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>Day 1 (Warmup)</span>
                <span>Day 7 (50%)</span>
                <span>Day 14 (Peak)</span>
              </div>
            </div>

            <Separator className="bg-slate-200/60" />

            {/* System Status Indicators */}
            <div className="space-y-2.5">
              <span className="text-xs font-semibold text-slate-800">Pipeline Health Checks</span>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/60 border border-white/50 text-xs">
                  <div className="flex items-center gap-2">
                    <Shield className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-medium text-slate-700">DMARC Policy</span>
                  </div>
                  <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    p=reject
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/60 border border-white/50 text-xs">
                  <div className="flex items-center gap-2">
                    <Server className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-medium text-slate-700">n8n Dispatch Webhook</span>
                  </div>
                  <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    Connected
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/60 border border-white/50 text-xs">
                  <div className="flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="font-medium text-slate-700">Warmup Reputation Score</span>
                  </div>
                  <span className="text-[10px] font-mono font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                    99.2% Healthy
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Reset / Live controls */}
          <div className="pt-6 border-t border-slate-200/60 flex flex-col gap-2">
            {isLive ? (
              <button
                onClick={resetLaunch}
                className="w-full py-2.5 px-4 rounded-xl border border-amber-300 bg-amber-50/80 hover:bg-amber-100/80 text-amber-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Return to Warmup Protocol</span>
              </button>
            ) : (
              <div className="text-[11px] text-center text-slate-400">
                System is in pre-flight warmup staging mode.
              </div>
            )}
          </div>
        </LiquidGlassWrapper>
      </SheetContent>
    </Sheet>
  )
}
