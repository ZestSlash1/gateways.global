'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import { useAnimatedNumber } from '@/lib/hooks/useAnimatedNumber'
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
  Inbox,
  Sparkles,
  Gauge,
  Loader2,
  Check,
  ChevronDown,
  ChevronUp,
  Mail,
  Users,
} from 'lucide-react'

interface ActiveBlastBannerProps {
  className?: string
}

export const ActiveBlastBanner = React.forwardRef<HTMLDivElement, ActiveBlastBannerProps>(
  ({ className = '' }, ref) => {
    const {
      campaigns,
      activeCampaignId,
      pauseCampaign,
      resumeCampaign,
      mailboxes,
      totalWarmupCap,
      warmupSentToday,
      warmupRemainingToday,
      loadRealData,
    } = useCampaignStore()

    const [emergencyHalted, setEmergencyHalted] = useState(false)
    const [confirmHalt, setConfirmHalt] = useState(false)
    // Errors from pause/resume/rate/pool requests (they used to fail silently).
    const [actionError, setActionError] = useState<string | null>(null)

    // Inline rate control panel
    const [showRateControls, setShowRateControls] = useState(false)
    const [applyingRate, setApplyingRate] = useState(false)
    const [rateApplied, setRateApplied] = useState(false)
    const [minDelay, setMinDelay] = useState(15)
    const [maxDelay, setMaxDelay] = useState(45)
    const [hourlyCap, setHourlyCap] = useState(180)
    // Tracks which campaign id the sliders currently reflect, so they re-sync when the
    // placeholder/mock campaign is replaced by the real one once loadRealData() resolves
    // (rather than getting permanently stuck on whatever loaded first).
    const [seededForCampaignId, setSeededForCampaignId] = useState<string | null>(null)

    // Mailbox pool picker — add more sending mailboxes and divide the remaining queue across them
    const [showMailboxPool, setShowMailboxPool] = useState(false)
    const [selectedMailboxPool, setSelectedMailboxPool] = useState<string[]>([])
    const [applyingMailboxPool, setApplyingMailboxPool] = useState(false)
    const [mailboxPoolMessage, setMailboxPoolMessage] = useState<string | null>(null)
    const [placementMetrics, setPlacementMetrics] = useState<{
      displayString: string
      overallPercentage: number | null
    } | null>(null)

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

    const runAction = async (action: () => Promise<void>) => {
      setActionError(null)
      try {
        await action()
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err))
      }
    }

    const handleNormalPause = () => {
      if (!activeCampaign) return
      setEmergencyHalted(false)
      setConfirmHalt(false)
      runAction(() => pauseCampaign(activeCampaign.id))
    }

    const handleEmergencyHalt = () => {
      if (!activeCampaign) return
      setEmergencyHalted(true)
      setConfirmHalt(false)
      runAction(() => pauseCampaign(activeCampaign.id))
    }

    const handleResume = () => {
      if (!activeCampaign) return
      setEmergencyHalted(false)
      setConfirmHalt(false)
      runAction(() => resumeCampaign(activeCampaign.id))
    }

    // Re-seed the rate sliders whenever the resolved campaign changes identity — this fires
    // again when the initial mock placeholder is swapped for the real Supabase row (different id),
    // so the sliders never get stuck showing a campaign that isn't actually on screen.
    useEffect(() => {
      if (activeCampaign && activeCampaign.id !== seededForCampaignId) {
        setMinDelay(activeCampaign.throttling.minDelaySeconds)
        setMaxDelay(activeCampaign.throttling.maxDelaySeconds)
        setHourlyCap(activeCampaign.throttling.maxPerHour)
        setSelectedMailboxPool(activeCampaign.throttling.selectedMailboxes || [])
        setSeededForCampaignId(activeCampaign.id)
      }
    }, [activeCampaign, seededForCampaignId])

    const handleApplyRateSettings = async () => {
      if (!activeCampaign) return
      setApplyingRate(true)
      setRateApplied(false)
      try {
        const res = await fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'modify',
            campaignId: activeCampaign.id,
            domain: activeCampaign.domain,
            throttling: {
              minDelaySeconds: minDelay,
              maxDelaySeconds: maxDelay,
              maxPerHour: hourlyCap,
            },
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          setRateApplied(true)
          await loadRealData()
          setTimeout(() => setRateApplied(false), 2500)
        } else {
          setActionError(data.error || `Saving the rate failed (HTTP ${res.status}).`)
        }
      } catch {
        setActionError('Network error: the rate was not saved.')
      } finally {
        setApplyingRate(false)
      }
    }

    const toggleMailboxInPool = (email: string) => {
      setSelectedMailboxPool((prev) =>
        prev.includes(email) ? prev.filter((m) => m !== email) : [...prev, email]
      )
    }

    const handleApplyMailboxPool = async () => {
      if (!activeCampaign || selectedMailboxPool.length === 0) return
      setApplyingMailboxPool(true)
      setMailboxPoolMessage(null)
      try {
        const res = await fetch('/api/campaigns/mailbox-pool', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: activeCampaign.id,
            mailboxes: selectedMailboxPool,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          const breakdown = Object.entries(data.perMailbox || {})
            .map(([mailbox, count]) => `${mailbox.split('@')[0]}: ${count}`)
            .join(', ')
          setMailboxPoolMessage(
            data.reassigned > 0
              ? `Divided ${data.reassigned.toLocaleString()} unsent recipients across ${selectedMailboxPool.length} mailboxes (${breakdown}). They'll send in parallel from here on.`
              : `Pool updated — nothing left unsent to redistribute right now.`
          )
          await loadRealData()
        } else {
          setMailboxPoolMessage(data.error || 'Failed to update the mailbox pool.')
        }
      } catch {
        setMailboxPoolMessage('Network error — could not reach the server.')
      } finally {
        setApplyingMailboxPool(false)
      }
    }

    // Smoothly tween the send/delivered counters instead of jumping on every poll.
    // Hooks must run unconditionally, so these use 0 as a harmless fallback in the
    // standby branch below (where they're never rendered).
    const animatedSentCount = useAnimatedNumber(activeCampaign?.sentCount ?? 0)
    const animatedDeliveredCount = useAnimatedNumber(activeCampaign?.deliveredCount ?? 0)

    // Poll faster than the page-level 15s refresh while a blast is actively running,
    // so "Dispatched" visibly ticks up in near-real-time instead of updating in big jumps.
    useEffect(() => {
      if (activeCampaign?.status !== 'running') return
      const interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          loadRealData()
        }
      }, 4000)
      return () => clearInterval(interval)
    }, [activeCampaign?.status, loadRealData])

    // Seed-inbox placement results for this campaign (none while no seed
    // inboxes are configured). A failed request shows "Unavailable", not "Pending".
    const [placementError, setPlacementError] = useState(false)
    useEffect(() => {
      if (!activeCampaign?.id) {
        setPlacementMetrics(null)
        return
      }
      setPlacementError(false)
      fetch(`/api/campaigns/placement?campaign_id=${encodeURIComponent(activeCampaign.id)}`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((data) => setPlacementMetrics(data?.metrics ?? null))
        .catch(() => setPlacementError(true))
    }, [activeCampaign?.id])

    // --- Standby State (No active or paused blast) ---
    if (!activeCampaign) {
      const readyMailboxesCount = mailboxes.filter((m) => m.status === 'active').length
      const connectedMailboxesCount = mailboxes.filter((m) => m.status !== 'paused').length
      return (
        <Card
          ref={ref}
          className={`card-opaque relative overflow-hidden rounded-2xl p-5 border border-[#3382F9]/15 shadow-sm transition-all duration-300 ${className}`}
        >
          <div className="absolute top-0 right-0 w-80 h-full bg-gradient-to-l from-[#3382F9]/[0.04] to-transparent pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0A041A] to-[#3382F9] border border-[#3382F9]/20 flex items-center justify-center shrink-0 text-white shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    No campaign is sending
                  </h2>
                </div>
                <p className="text-xs text-slate-500">
                  {connectedMailboxesCount} sending mailbox{connectedMailboxesCount === 1 ? '' : 'es'}
                  {readyMailboxesCount < connectedMailboxesCount &&
                    ` (${readyMailboxesCount} at full volume)`}{' '}
                  • {warmupRemainingToday.toLocaleString()} of {totalWarmupCap.toLocaleString()} sends left today (UTC)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
              <Link
                href="/campaigns"
                className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#3382F9] px-3 py-1.5 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <span>View Campaigns</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/campaigns/new"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0A041A] to-[#3382F9] hover:from-[#1A1230] hover:to-[#2570e0] text-white text-xs font-bold shadow-md shadow-[#3382F9]/25 transition-all duration-200 border border-[#3382F9]/30"
              >
                <Rocket className="w-4 h-4" />
                <span>New Campaign</span>
              </Link>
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
    // Progress bar/percent track the animated (tweening) count so they move in lockstep
    // with the number as it counts up, instead of the bar snapping ahead of the digits.
    const progressPercent = Math.min(100, Math.round((animatedSentCount / totalLeads) * 1000) / 10)

    // Pace and ETA. Two limits apply: the delay between sends (per mailbox)
    // and each mailbox's warmup cap per UTC day. The cap is almost always the
    // binding one (20–150/day), so the ETA is in days at today's caps (caps
    // grow on clean sending days, so it's an upper bound).
    const poolEmails = new Set(
      (activeCampaign.throttling.selectedMailboxes?.length
        ? activeCampaign.throttling.selectedMailboxes
        : mailboxes.map((m) => m.email)
      ).map((e) => e.toLowerCase())
    )
    const pool = mailboxes.filter((m) => m.status !== 'paused' && poolEmails.has(m.email.toLowerCase()))
    const poolDailyCap = pool.reduce((sum, m) => sum + (m.dailyLimit || 0), 0)
    const poolLeftToday = pool.reduce((sum, m) => sum + Math.max(0, (m.dailyLimit || 0) - (m.sentToday || 0)), 0)
    const avgDelaySeconds = Math.max(
      1,
      (activeCampaign.throttling.minDelaySeconds + activeCampaign.throttling.maxDelaySeconds) / 2
    )
    const perMailboxPerHour = Math.min(3600 / avgDelaySeconds, activeCampaign.throttling.maxPerHour || Infinity)
    const pacePerHour = Math.round(perMailboxPerHour * pool.length)
    const remainingLeads = Math.max(0, activeCampaign.totalLeads - sentCount)
    const daysLeft =
      remainingLeads <= poolLeftToday || poolDailyCap === 0
        ? 0
        : Math.ceil((remainingLeads - poolLeftToday) / poolDailyCap)
    const etaString = !isRunning
      ? isHalted
        ? 'Halted'
        : 'Paused'
      : remainingLeads === 0
      ? 'Finishing'
      : pool.length === 0
      ? 'No sending mailbox'
      : daysLeft === 0
      ? `today (~${Math.max(1, Math.ceil(remainingLeads / Math.max(1, pacePerHour)))}h)`
      : `~${daysLeft + 1} days at today's caps`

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
              ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500'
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
                    ? 'bg-rose-50 border-rose-200 text-danger-strong'
                    : isRunning
                    ? 'bg-emerald-50 border-emerald-200 text-success-strong'
                    : 'bg-amber-50 border-amber-200 text-warning-strong'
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
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#3382F9] transition-colors px-2.5 py-1.5 rounded-xl hover:bg-slate-100 border border-transparent hover:border-slate-200"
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
                  Campaign paused. Its queue stops before the next send; other campaigns are not affected.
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
                <span className="font-mono font-bold text-slate-900 inline-block transition-transform duration-300 ease-out">
                  {animatedSentCount.toLocaleString()}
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
                    ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 shadow-sm shadow-emerald-500/30'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500'
                }`}
                style={{ width: `${Math.max(1, progressPercent)}%` }}
              />
            </div>
          </div>

          {/* Bottom Telemetry Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-1 text-xs">
            {/* Speed */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <Zap className="w-4 h-4 text-[#3382F9] shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Pool capacity
                </span>
                <span className="font-mono font-bold text-slate-800" title="Sends left today across this campaign's mailboxes (each stops at its warmup cap)">
                  {poolLeftToday.toLocaleString()} left today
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

            {/* Delivered (accepted by recipient's mail server without a hard bounce) */}
            <div
              className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60"
              title="Sent and accepted by recipient mail servers without an immediate hard bounce"
            >
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Delivered
                </span>
                <span className="font-mono font-bold text-slate-800 inline-block">
                  {animatedDeliveredCount.toLocaleString()} (
                  {sentCount > 0 ? `${Math.round((activeCampaign.deliveredCount / sentCount) * 1000) / 10}%` : '—'})
                </span>
              </div>
            </div>

            {/* Inbox Placement (seed test) */}
            <div
              className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60"
              title="Inbox vs spam placement from seed inboxes, when seed accounts are configured"
            >
              <Inbox className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  Inbox Placement (seed test)
                </span>
                <span className="font-mono font-bold text-slate-800 inline-block truncate max-w-[140px]" title={placementMetrics?.displayString || 'Pending'}>
                  {placementError ? 'Unavailable' : placementMetrics?.displayString || 'No results'}
                </span>
              </div>
            </div>

            {/* Open / Reply Conversion */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/60">
              <Radio className="w-4 h-4 text-violet-600 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-medium block uppercase tracking-wider">
                  {activeCampaign.throttling.trackOpens ? 'Opens / Clicks' : 'Clicks'}
                </span>
                <span className="font-mono font-bold text-slate-800">
                  {activeCampaign.throttling.trackOpens
                    ? `${activeCampaign.openedCount} / ${activeCampaign.clickedCount ?? 0}`
                    : activeCampaign.clickedCount ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* Ramp & Rate Override */}
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/60 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap text-xs">
                <Gauge className="w-4 h-4 text-[#3382F9] shrink-0" />
                <span className="font-semibold text-slate-700">Warmup caps today (UTC)</span>
                <span className="font-mono text-slate-500">
                  {warmupSentToday.toLocaleString()} / {totalWarmupCap.toLocaleString()} used across sending mailboxes
                  {' '}({warmupRemainingToday.toLocaleString()} left)
                </span>
                <Link href="/manage" className="text-[11px] text-[#3382F9] hover:underline">
                  Change per-mailbox caps
                </Link>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowRateControls((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <span>Adjust Rate</span>
                  {showRateControls ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowMailboxPool((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Mailboxes</span>
                  {showMailboxPool ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {actionError && (
              <p className="text-[11px] text-rose-700 font-semibold leading-snug">{actionError}</p>
            )}

            {showRateControls && (
              <div className="pt-2 border-t border-slate-200/70 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Delay Jitter */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                      <span>Delay Between Sends</span>
                      <span className="font-mono text-[#3382F9]">
                        {minDelay}s – {maxDelay}s
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={5}
                        max={120}
                        step={1}
                        value={minDelay}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          setMinDelay(val)
                          setMaxDelay((prev) => Math.max(val + 5, prev))
                        }}
                        className="w-full accent-[#3382F9] cursor-pointer"
                      />
                      <input
                        type="range"
                        min={10}
                        max={180}
                        step={1}
                        value={maxDelay}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          setMaxDelay(val)
                          setMinDelay((prev) => Math.min(val - 5, prev))
                        }}
                        className="w-full accent-[#3382F9] cursor-pointer"
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Faster (spikier)</span>
                      <span>Slower (safer)</span>
                    </div>
                  </div>

                  {/* Hourly Cap */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                      <span>Hourly Cap (per mailbox)</span>
                      <span className="font-mono text-warning-strong">{hourlyCap}/hr</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={350}
                      step={10}
                      value={hourlyCap}
                      onChange={(e) => setHourlyCap(Number(e.target.value))}
                      className="w-full accent-[#F79009] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>20/hr (Safe)</span>
                      <span>350/hr (Aggressive)</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-400">
                    Applies to this campaign&apos;s live dispatch queue immediately — not just the next launch.
                  </p>
                  <button
                    type="button"
                    onClick={handleApplyRateSettings}
                    disabled={applyingRate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {applyingRate ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : rateApplied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#3382F9]" />
                    )}
                    <span>
                      {applyingRate ? 'Applying…' : rateApplied ? 'Applied to Live Blast' : 'Apply to Live Blast'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {showMailboxPool && (
              <div className="pt-2 border-t border-slate-200/70 space-y-3">
                <p className="text-[11px] text-slate-500 leading-snug">
                  Tick any mailboxes to add to this campaign&apos;s sending pool. Every recipient still
                  waiting to be sent gets divided evenly across whichever mailboxes are checked below,
                  and each one sends in parallel with its own warmup cap — more mailboxes means the
                  remaining queue drains faster without overloading any single inbox.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mailboxes.map((mb) => {
                    const checked = selectedMailboxPool.includes(mb.email)
                    const isPaused = mb.status === 'paused'
                    return (
                      <label
                        key={mb.id}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
                          isPaused
                            ? 'border-slate-200 bg-slate-100/50 text-slate-400 cursor-not-allowed'
                            : checked
                            ? 'border-[#3382F9]/40 bg-[#3382F9]/5 cursor-pointer'
                            : 'border-slate-200 bg-white hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isPaused}
                          onChange={() => toggleMailboxInPool(mb.email)}
                          className="accent-[#3382F9] cursor-pointer disabled:cursor-not-allowed"
                        />
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-800 truncate">{mb.email}</div>
                          <div className="text-[10px] text-slate-400">
                            {mb.status} • {mb.dailyLimit.toLocaleString()}/day cap
                          </div>
                        </div>
                      </label>
                    )
                  })}
                </div>

                {mailboxPoolMessage && (
                  <p className="text-[11px] text-slate-500 leading-snug">{mailboxPoolMessage}</p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-400">
                    {selectedMailboxPool.length === 0
                      ? 'Select at least one mailbox.'
                      : `${selectedMailboxPool.length} mailbox${selectedMailboxPool.length === 1 ? '' : 'es'} selected.`}
                  </p>
                  <button
                    type="button"
                    onClick={handleApplyMailboxPool}
                    disabled={applyingMailboxPool || selectedMailboxPool.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {applyingMailboxPool ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Users className="w-3.5 h-3.5 text-[#3382F9]" />
                    )}
                    <span>{applyingMailboxPool ? 'Dividing…' : 'Divide Queue Across These Mailboxes'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>
    )
  }
)

ActiveBlastBanner.displayName = 'ActiveBlastBanner'
