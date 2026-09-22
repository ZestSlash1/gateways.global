'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useCampaignStore } from '@/lib/campaign-store'
import type { SendReadinessResult, ReadinessCheckItem, ReadinessColor } from '@/lib/readiness-check'
import { READINESS_LAYERS } from '@/lib/readiness-layers'
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Sparkles,
  Lock,
  Globe2,
  Ban,
  Gauge,
  Users2,
  Info,
  Server,
  Inbox,
  TrendingDown,
} from 'lucide-react'

interface SendReadinessProps {
  className?: string
}

export const SendReadiness = React.forwardRef<HTMLDivElement, SendReadinessProps>(
  ({ className = '' }, ref) => {
    const { domain } = useCampaignStore()
    const activeDomain = domain || 'gateways.global'

    const [readiness, setReadiness] = useState<SendReadinessResult | null>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [lastRefreshedTime, setLastRefreshedTime] = useState<string | null>(null)

    const fetchStatus = useCallback(async () => {
      setIsLoading(true)
      try {
        const res = await fetch(`/api/readiness?domain=${encodeURIComponent(activeDomain)}`)
        const body = (await res.json()) as { ok: boolean; readiness?: SendReadinessResult; error?: string }
        if (!res.ok || !body.readiness) throw new Error(body.error || `HTTP ${res.status}`)
        setReadiness(body.readiness)
        setLastRefreshedTime(
          new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        )
      } catch (err) {
        console.error('[SendReadiness] Failed to evaluate readiness:', err)
      } finally {
        setIsLoading(false)
      }
    }, [activeDomain])

    useEffect(() => {
      fetchStatus()
    }, [fetchStatus])

    // Status styling helpers
    const getStatusTheme = (status: ReadinessColor) => {
      switch (status) {
        case 'green':
          return {
            border: 'border-emerald-200/80 hover:border-emerald-300',
            bgGlow: 'from-emerald-500/10 via-teal-500/5 to-transparent',
            badgeBg: 'bg-emerald-500/15 text-emerald-800 border-emerald-300/80',
            pillDot: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]',
            icon: ShieldCheck,
            iconColor: 'text-emerald-600',
            iconBg: 'bg-emerald-50 border-emerald-200/60',
            bannerTitle: 'Send Engine Primed: Ready to Dispatch',
          }
        case 'yellow':
          return {
            border: 'border-amber-200/80 hover:border-amber-300',
            bgGlow: 'from-amber-500/10 via-yellow-500/5 to-transparent',
            badgeBg: 'bg-amber-500/15 text-amber-800 border-amber-300/80',
            pillDot: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.7)]',
            icon: AlertTriangle,
            iconColor: 'text-amber-600',
            iconBg: 'bg-amber-50 border-amber-200/60',
            bannerTitle: 'Send Engine Degraded: Caution Advised',
          }
        case 'red':
          return {
            border: 'border-rose-200/80 hover:border-rose-300',
            bgGlow: 'from-rose-500/15 via-red-500/5 to-transparent',
            badgeBg: 'bg-rose-500/15 text-rose-800 border-rose-300/80',
            pillDot: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]',
            icon: ShieldAlert,
            iconColor: 'text-rose-600',
            iconBg: 'bg-rose-50 border-rose-200/60',
            bannerTitle: 'Send Engine Locked: Dispatch Blocked',
          }
      }
    }

    const getItemIcon = (id: ReadinessCheckItem['id']) => {
      switch (id) {
        case 'dns':
          return Globe2
        case 'blacklist':
          return Ban
        case 'send_cap':
          return Gauge
        case 'suppression_sync':
          return Users2
        case 'ptr':
          return Server
        case 'bounce_rate':
          return TrendingDown
        case 'placement':
          return Inbox
      }
    }

    const worstStatus = (items: ReadinessCheckItem[]): ReadinessColor =>
      items.some((i) => i.status === 'red') ? 'red' : items.some((i) => i.status === 'yellow') ? 'yellow' : 'green'

    const currentTheme = getStatusTheme(readiness?.status || 'green')
    const StatusIcon = currentTheme.icon

    return (
      <TooltipProvider delay={100}>
        <Card
          ref={ref}
          className={`card-opaque glass relative overflow-hidden rounded-2xl p-5 border transition-all duration-300 ${currentTheme.border} ${className}`}
        >
          {/* Subtle Ambient Radial Glow */}
          <div
            className={`absolute -top-12 -right-12 w-96 h-48 bg-gradient-to-bl ${currentTheme.bgGlow} blur-2xl pointer-events-none`}
          />

          {/* Top Bar: Traffic Light Badge & Refresh Actions */}
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-xs ${currentTheme.iconBg}`}
              >
                <StatusIcon className={`w-5 h-5 ${currentTheme.iconColor}`} />
              </div>

              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                    {currentTheme.bannerTitle}
                  </h2>

                  {/* Bold Traffic-Light Pill */}
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-mono font-bold tracking-wide border shadow-2xs ${currentTheme.badgeBg}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${currentTheme.pillDot} animate-pulse`} />
                    {readiness?.status === 'green' && 'READY'}
                    {readiness?.status === 'yellow' && 'DEGRADED'}
                    {readiness?.status === 'red' && 'BLOCKED'}
                  </span>
                </div>

                <p className="text-xs text-slate-500 mt-0.5">
                  {readiness?.summary ||
                    'Checking each deliverability layer: domain, infrastructure, sending, and placement...'}
                </p>
              </div>
            </div>

            {/* Quick Actions / Refresh Trigger */}
            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              {lastRefreshedTime && (
                <span className="text-[11px] font-mono text-slate-400 hidden sm:inline-block">
                  Checked at {lastRefreshedTime}
                </span>
              )}
              <button
                type="button"
                onClick={fetchStatus}
                disabled={isLoading}
                aria-label="Re-check send readiness"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/90 bg-white/80 hover:bg-white text-slate-700 text-xs font-semibold shadow-2xs hover:shadow-xs transition-all duration-150 cursor-pointer disabled:opacity-60 active:scale-95"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin text-indigo-600' : ''}`}
                />
                <span>{isLoading ? 'Inspecting Fleet...' : 'Re-check'}</span>
              </button>
            </div>
          </div>

          {/* One column per deliverability layer, so a failure points at the layer to fix */}
          <div className="relative mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-200/70">
            {READINESS_LAYERS.map((layer) => {
              const layerItems = (readiness?.items || []).filter((i) => i.layer === layer.id)
              const layerStatus = worstStatus(layerItems)
              return (
                <section key={layer.id} data-testid={`readiness-layer-${layer.id}`} className="space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5 px-0.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        layerItems.length === 0
                          ? 'bg-slate-300'
                          : layerStatus === 'green'
                          ? 'bg-emerald-500'
                          : layerStatus === 'yellow'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                    />
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-700">{layer.title}</h3>
                    <span className="text-[10px] text-slate-400 truncate">{layer.description}</span>
                  </div>
            {layerItems.map((item) => {
              const ItemIcon = getItemIcon(item.id)
              const isPassing = item.status === 'green'
              const isWarning = item.status === 'yellow'
              const isBlocked = item.status === 'red'

              const itemBox = (
                <div
                  className={`p-3 rounded-xl border transition-all duration-200 cursor-default ${
                    isPassing
                      ? 'bg-slate-50/70 border-slate-200/70 hover:bg-white hover:border-slate-300'
                      : isWarning
                      ? 'bg-amber-50/60 border-amber-200/90 hover:bg-amber-50/90'
                      : 'bg-rose-50/60 border-rose-200/90 hover:bg-rose-50/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div
                        className={`p-1 rounded-md shrink-0 ${
                          isPassing
                            ? 'bg-slate-200/60 text-slate-700'
                            : isWarning
                            ? 'bg-amber-200/70 text-amber-900'
                            : 'bg-rose-200/70 text-rose-900'
                        }`}
                      >
                        <ItemIcon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {item.title}
                      </span>
                    </div>

                    {/* Status Pill Badge */}
                    <div className="shrink-0">
                      {isPassing && (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-2 font-mono bg-emerald-50 text-emerald-700 border-emerald-200 flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Pass</span>
                        </Badge>
                      )}
                      {isWarning && (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-2 font-mono bg-amber-50 text-amber-800 border-amber-300 flex items-center gap-1"
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          <span>Warn</span>
                        </Badge>
                      )}
                      {isBlocked && (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-2 font-mono bg-rose-50 text-rose-800 border-rose-300 flex items-center gap-1"
                        >
                          <XCircle className="w-3 h-3 text-rose-600" />
                          <span>Block</span>
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 font-medium truncate">
                    {item.headline}
                  </div>

                  {item.reason && (
                    <div
                      className={`text-[10px] mt-1 line-clamp-1 font-medium ${
                        isBlocked ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      {item.reason}
                    </div>
                  )}
                </div>
              )

              // If item is not green, wrap in Tooltip with detailed one-line reason
              if (!isPassing && item.reason) {
                return (
                  <Tooltip key={item.id}>
                    <TooltipTrigger className="w-full text-left cursor-help focus:outline-none">
                      {itemBox}
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="max-w-xs text-xs bg-slate-900 text-slate-100 p-2.5 rounded-xl shadow-xl border border-slate-800 font-sans"
                    >
                      <div className="flex items-start gap-1.5">
                        <Info className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-white">{item.title}</p>
                          <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                            {item.reason}
                          </p>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                )
              }

              return <div key={item.id}>{itemBox}</div>
            })}
                </section>
              )
            })}
          </div>
        </Card>
      </TooltipProvider>
    )
  }
)

SendReadiness.displayName = 'SendReadiness'
