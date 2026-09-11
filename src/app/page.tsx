'use client'

import { useEffect, useRef } from 'react'
import { useGsapEntrance } from '@/lib/gsap-hooks'
import { useCampaignStore } from '@/lib/campaign-store'
import { shouldShowFirstRunChecklist } from '@/lib/first-run'
import { SendReadiness } from '@/components/dashboard/SendReadiness'
import { FirstRunChecklist } from '@/components/dashboard/FirstRunChecklist'
import { ActiveBlastBanner } from '@/components/dashboard/ActiveBlastBanner'
import { LiveStreamFeed } from '@/components/dashboard/LiveStreamFeed'
import { PipelineStrip } from '@/components/dashboard/PipelineStrip'
import { StatCard } from '@/components/dashboard/StatCard'
import { DeliveryMiniCard } from '@/components/dashboard/DeliveryMiniCard'
import { RampChart } from '@/components/dashboard/RampChart'
import { EngagementFunnel } from '@/components/dashboard/EngagementFunnel'
import {
  Send,
  CheckCircle,
  Eye,
  MessageSquare,
  Sparkles,
} from 'lucide-react'

export default function OverviewPage() {
  const {
    stats,
    domain,
    rampDay,
    totalRampDays,
    isLive,
    loadRealData,
    firstRunPreviewMode,
  } = useCampaignStore()

  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  const isFirstRun = shouldShowFirstRunChecklist(stats.totalSent, firstRunPreviewMode)

  // Refs for GSAP staggered entrance
  const headerRef = useRef<HTMLDivElement>(null)
  const sendReadinessRef = useRef<HTMLDivElement>(null)
  const firstRunRef = useRef<HTMLDivElement>(null)
  const blastBannerRef = useRef<HTMLDivElement>(null)
  const pipelineRef = useRef<HTMLDivElement>(null)
  const statsRef = useRef<HTMLDivElement>(null)
  const miniCardsRef = useRef<HTMLDivElement>(null)
  const chartsRef = useRef<HTMLDivElement>(null)
  const streamFeedRef = useRef<HTMLDivElement>(null)

  useGsapEntrance(
    isFirstRun
      ? [headerRef, sendReadinessRef, firstRunRef]
      : [
          headerRef,
          sendReadinessRef,
          blastBannerRef,
          pipelineRef,
          statsRef,
          miniCardsRef,
          chartsRef,
          streamFeedRef,
        ]
  )

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div ref={headerRef} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Email Analytics & Ramp Telemetry
            </h1>
            {isLive ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                Live Dispatching
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <Sparkles className="w-3 h-3" />
                Warmup Stage: Day {rampDay}/{totalRampDays}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time deliverability telemetry, mailbox health, and graduated volume scaling for{' '}
            <span className="font-semibold text-slate-700 font-mono">{domain}</span>.
          </p>
        </div>
      </div>

      {/* Traffic-Light Send Readiness Indicator - ALWAYS VISIBLE */}
      <SendReadiness ref={sendReadinessRef} />

      {/* Conditionally render First-Run Checklist (for new domains with 0 sends or in preview mode) OR Normal Telemetry */}
      {isFirstRun ? (
        <FirstRunChecklist ref={firstRunRef} />
      ) : (
        <>
          {/* Live Active Blast Telemetry Banner or Standby Card */}
          <ActiveBlastBanner ref={blastBannerRef} />

          {/* 5-Node Pipeline Strip */}
          <PipelineStrip ref={pipelineRef} />

          {/* Primary Metric StatCards */}
          <div ref={statsRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Dispatched"
              value={stats.totalSent}
              delta="+18.4%"
              deltaType="positive"
              subtitle="vs. previous stage"
              icon={Send}
            />
            <StatCard
              label="Delivered Rate"
              value={stats.deliveredRate}
              decimals={1}
              suffix="%"
              delta="+0.3%"
              deltaType="positive"
              subtitle="99.2% benchmark"
              icon={CheckCircle}
            />
            <StatCard
              label="Open Rate"
              value={stats.openRate}
              decimals={1}
              suffix="%"
              delta="+4.2%"
              deltaType="positive"
              subtitle="unique opens"
              icon={Eye}
            />
            <StatCard
              label="Reply / Conversion"
              value={stats.replyRate}
              decimals={1}
              suffix="%"
              delta="+1.1%"
              deltaType="positive"
              subtitle="positive responses"
              icon={MessageSquare}
            />
          </div>

          {/* Secondary Delivery Quality Mini Cards */}
          <div ref={miniCardsRef} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <DeliveryMiniCard
              label="Inbox Placement"
              value="99.4%"
              subtext="Primary folder deliverability"
              sparklineData={[97.8, 98.2, 98.9, 99.1, 99.4, 99.4]}
              trendColor="emerald"
            />
            <DeliveryMiniCard
              label="Bounce Rate"
              value={`${stats.bounceRate}%`}
              subtext="Hard & soft bounce threshold <2%"
              sparklineData={[1.8, 1.4, 1.1, 0.9, 0.8, 0.8]}
              trendColor="rose"
            />
            <DeliveryMiniCard
              label="Spam Complaint Rate"
              value={`${stats.spamRate}%`}
              subtext="Industry ceiling limit: 0.10%"
              sparklineData={[0.05, 0.04, 0.03, 0.02, 0.02, 0.02]}
              trendColor="emerald"
            />
          </div>

          {/* Charts & Analytics Grid */}
          <div ref={chartsRef} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <RampChart />
            <EngagementFunnel />
          </div>

          {/* Real-time Cyber-Telemetry Dispatch Stream */}
          <LiveStreamFeed ref={streamFeedRef} />
        </>
      )}
    </div>
  )
}
