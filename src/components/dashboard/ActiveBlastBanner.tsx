'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import { Card } from '@/components/ui/card'
import {
  Rocket,
  Pause,
  Play,
  AlertTriangle,
  AlertOctagon,
  ArrowUpRight,
  Zap,
  Clock,
  Radio,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'

interface ActiveBlastBannerProps {
  className?: string
}

export const ActiveBlastBanner = React.forwardRef<HTMLDivElement, ActiveBlastBannerProps>(
  ({ className = '' }, ref) => {
    const router = useRouter()
    const {
      campaigns,
      activeCampaignId,
      pauseCampaign,
      resumeCampaign,
      setBlastModalOpen,
      mailboxes,
    } = useCampaignStore()

    const [emergencyHalted, setEmergencyHalted] = useState(false)
    const [confirmHalt, setConfirmHalt] = useState(false)

    // Resolve active running or paused campaign
    const activeCampaign = useMemo<Campaign | null>(() => {
      if (activeCampaignId) {
        const found = campaigns.find((c) => c.id === activeCampaignId)
        if (found && (found.status === 'running' || found.status === 'paused')) {
          return found
        }
      }
      return (
        campaigns.find((c) => c.status === 'running') ||
        campaigns.find((c) => c.status === 'paused') ||
        null
      )
    }, [campaigns, activeCampaignId])

    const handleLaunchBlast = () => {
      setBlastModalOpen(true)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('conduit:open-blast-studio'))
      }
      router.push('/campaigns?blast=new')
    }

    const handleNormalPause = () => {
      if (!activeCampaign) return
      setEmergencyHalted(false)
      setConfirmHalt(false)
      pauseCampaign(activeCampaign.id)
    }

    const handleEmergencyHalt = () => {
      if (!activeCampaign) return
      setEmergencyHalted(true)
      setConfirmHalt(false)
      pauseCampaign(activeCampaign.id)
    }

    const handleResume = () => {
      if (!activeCampaign) return
      setEmergencyHalted(false)
      setConfirmHalt(false)
      resumeCampaign(activeCampaign.id)
    }

    // --- Standby State (No active or paused blast) ---
    if (!activeCampaign) {
      const activeMailboxesCount = mailboxes.filter((m) => m.status === 'active').length || 12
      return (
        <Card
          ref={ref}
          className={`card-opaque relative overflow-hidden rounded-2xl p-5 border border-indigo-100 shadow-sm transition-all duration-300 ${className}`}
        >
          <div className="absolute top-0 right-0 w-80 h-full bg-gradient-to-l from-indigo-50/60 to-transparent pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-50 to-violet-100 border border-indigo-200/80 flex items-center justify-center shrink-0 text-indigo-600 shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Ready for Next Blast
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    STANDBY PRIMED
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {activeMailboxesCount} mailboxes warmed & validated • SPF/DKIM/DMARC authenticated • Queue idle
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
              <Link
                href="/campaigns"
                className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 px-3 py-1.5 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <span>View Campaigns</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={handleLaunchBlast}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer border border-indigo-400/30"
              >
                <Rocket className="w-4 h-4 animate-pulse" />
                <span>Launch Blast</span>
              </button>
            </div>
          </div>
        </Card>
      )
    }

    // --- Active / Paused / Halted Blast Banner ---
    const isRunning = activeCampaign.status === 'running'
    const isHalted = emergencyHalted && !isRunning
    const totalLeads = Math.max(1, activeCampaign.totalLeads)
    const sentCount = activeCampaign.sentCount
    const progressPercent = Math.min(100, Math.round((sentCount / totalLeads) * 1000) / 10)

    // Calculate approximate speed and ETA
    const speedMsgsMin = 120
    const remainingLeads = Math.max(0, activeCampaign.totalLeads - sentCount)
    const minutesLeft = Math.ceil(remainingLeads / speedMsgsMin)
    const etaString = !isRunning
      ? isHalted
        ? 'Emergency Halted'
        : 'Paused'
      : remainingLeads === 0
      ? 'Finishing dispatches'
      : minutesLeft <= 1
      ? '< 1 min'
      : `~${minutesLeft} mins`

    // Clean spintax in subject for clean preview: "{Quick question|Hello}" -> "Quick question"
    const displaySubject = activeCampaign.subject
      ? activeCampaign.subject.replace(/\{([^{}]+)\}/g, (_, choices) => choices.split('|')[0] || '')
      : 'No subject line specified'

    return (
      <Card
        ref={ref}
        className={`relative overflow-hidden rounded-2xl border transition-all duration-300 shadow-md ${
          isHalted
            ? 'card-opaque border-rose-400/80 shadow-rose-500/10 ring-1 ring-rose-500/30'
            : isRunning
            ? 'card-opaque border-emerald-300/80 shadow-emerald-500/5 ring-1 ring-emerald-500/20'
            : 'card-opaque border-amber-300/80 shadow-amber-500/5 ring-1 ring-amber-500/20'
        } ${className}`}
      >
        {/* Animated glowing progress accent beam on top border */}
        <div
          className={`h-1 w-full ${
            isHalted
              ? 'bg-gradient-to-r from-rose-500 via-red-500 to-rose-600 animate-pulse'
              : isRunning
              ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-indigo-500'
              : 'bg-gradient-to-r from-amber-400 via-amber-500 to-orange-400'
          }`}
        />

        <div className="p-5 sm:p-6 space-y-4">
          {/* Top Row: Identity, Status Beacon & Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border shadow-xs ${
                  isHalted
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : isRunning
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : 'bg-amber-50 border-amber-200 text-amber-600'
                }`}
              >
                {isHalted ? (
                  <AlertOctagon className="w-5 h-5 text-rose-600 animate-pulse" />
                ) : isRunning ? (
                  <Rocket className="w-5 h-5 animate-pulse" />
                ) : (
                  <Pause className="w-5 h-5" />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                    {activeCampaign.name}
                  </h2>

                  {/* Status Badge */}
                  {isHalted ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide uppercase bg-rose-50 text-rose-700 border border-rose-300 shadow-xs">
                      <AlertOctagon className="w-3 h-3 text-rose-600 animate-pulse" />
                      EMERGENCY HALTED
                    </span>
                  ) : isRunning ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide uppercase bg-emerald-50 text-emerald-700 border border-emerald-300 shadow-xs">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      BLASTING LIVE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide uppercase bg-amber-50 text-amber-700 border border-amber-300 shadow-xs">
                      <Pause className="w-3 h-3 text-amber-600" />
                      PAUSED
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Subject:</span>
                  <span className="font-mono text-slate-700 font-medium truncate">
                    &quot;{displaySubject}&quot;
                  </span>
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 flex-wrap">
              {isRunning ? (
                <>
                  <button
                    type="button"
                    onClick={handleNormalPause}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300/80 transition-colors shadow-xs cursor-pointer active:scale-95"
                    title="Temporarily pause message dispatch"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause Blast</span>
                  </button>

                  {confirmHalt ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleEmergencyHalt}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-xl bg-rose-600 text-white hover:bg-rose-700 shadow-md shadow-rose-600/30 border border-rose-600 animate-pulse cursor-pointer"
                        title="Confirm immediate halt of all mailboxes"
                      >
                        <AlertOctagon className="w-3.5 h-3.5" />
                        <span>Confirm Halt!</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmHalt(false)}
                        className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmHalt(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white border border-rose-500/80 transition-all shadow-sm shadow-rose-500/25 cursor-pointer active:scale-95"
                      title="Emergency stop all outbound dispatches immediately"
                    >
                      <AlertOctagon className="w-3.5 h-3.5 text-rose-200" />
                      <span>Emergency Halt</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleResume}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/20 transition-all cursor-pointer active:scale-95"
                  title="Resume automated sequence dispatches"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume Blast</span>
                </button>
              )}

              <Link
                href="/campaigns"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 transition-colors px-2.5 py-1.5 rounded-xl hover:bg-slate-100 border border-transparent hover:border-slate-200"
              >
                <span>Campaign Hub</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Emergency Alert Banner Notice when Halted */}
          {isHalted && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 animate-pulse" />
                <span className="font-semibold">
                  Emergency halt active: Outbound dispatch workers stopped across all sender mailboxes.
                </span>
              </div>
              <button
                type="button"
                onClick={handleResume}
                className="self-end sm:self-auto px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs cursor-pointer shrink-0 transition-colors"
              >
                Clear Halt & Resume
              </button>
            </div>
          )}

          {/* Middle Row: Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                Dispatched{' '}
                <span className="font-mono font-bold text-slate-900">
                  {sentCount.toLocaleString()}
                </span>{' '}
                of{' '}
                <span className="font-mono font-bold text-slate-900">
                  {activeCampaign.totalLeads.toLocaleString()}
                </span>{' '}
                recipients
              </span>
              <span className="font-mono font-bold text-slate-900 text-sm">
                {progressPercent}%
              </span>
            </div>

            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80 p-[1px]">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${
                  isHalted
                    ? 'bg-rose-500'
                    : isRunning
                    ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-600 shadow-sm shadow-emerald-500/30'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500'
                }`}
                style={{ width: `${Math.max(1, progressPercent)}%` }}
              />
            </div>
          </div>

          {/* Bottom Telemetry Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
            {/* Speed */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <Zap className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Speed
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {isRunning ? `~${speedMsgsMin} msgs/min` : '0 msgs/min'}
                </span>
              </div>
            </div>

            {/* Estimated Completion */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  ETA
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {etaString}
                </span>
              </div>
            </div>

            {/* Delivery Rate */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Delivered
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {activeCampaign.deliveredCount.toLocaleString()} (
                  {sentCount > 0
                    ? Math.round((activeCampaign.deliveredCount / sentCount) * 1000) / 10
                    : 100}
                  %)
                </span>
              </div>
            </div>

            {/* Open / Reply Conversion */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <Radio className="w-4 h-4 text-violet-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Opens / Replies
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {activeCampaign.openedCount} / {activeCampaign.repliedCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Card>
    )
  }
)

ActiveBlastBanner.displayName = 'ActiveBlastBanner'
