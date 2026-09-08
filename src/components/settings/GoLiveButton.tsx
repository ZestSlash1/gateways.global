'use client'

import { useCampaignStore } from '@/lib/campaign-store'
import { LiquidGlassWrapper } from '../layout/LiquidGlassWrapper'
import { Rocket, CheckCircle2 } from 'lucide-react'

export function GoLiveButton() {
  const { isLive, runLaunchSequence } = useCampaignStore()

  if (isLive) {
    return (
      <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-semibold shadow-sm">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        <span>System is Live</span>
      </div>
    )
  }

  return (
    <LiquidGlassWrapper
      cornerRadius={999}
      blurAmount={0.08}
      elasticity={0.35}
      aberrationIntensity={1.5}
      displacementScale={45}
      className="glass-button cursor-pointer transition-transform active:scale-95 px-4 py-1.5 rounded-full text-white flex items-center gap-2 shadow-lg hover:shadow-emerald-500/25"
      onClick={() => runLaunchSequence()}
    >
      <Rocket className="w-3.5 h-3.5 text-white animate-bounce" />
      <span className="text-xs font-semibold tracking-wide">Go Live</span>
    </LiquidGlassWrapper>
  )
}
