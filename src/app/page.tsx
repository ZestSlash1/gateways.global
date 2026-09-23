'use client'

import React, { useState, useEffect } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { useLeadsStore } from '@/lib/leads-store'
import { shouldShowFirstRunChecklist } from '@/lib/first-run'
import { QuickActions } from '@/components/dashboard/QuickActions'
import { ActiveAutomationsCard } from '@/components/dashboard/ActiveAutomationsCard'
import { ReputationGauge } from '@/components/dashboard/ReputationGauge'
import { IpReputationPanel } from '@/components/dashboard/IpReputationPanel'
import { BehanceStatCards } from '@/components/dashboard/BehanceStatCards'
import { CampaignPerformanceChart } from '@/components/dashboard/CampaignPerformanceChart'
import { DeliverabilityCard } from '@/components/dashboard/DeliverabilityCard'
import { ScheduleTimeline } from '@/components/dashboard/ScheduleTimeline'
import { ExtendedAnalytics } from '@/components/dashboard/ExtendedAnalytics'
import { CsvUploadModal } from '@/components/leads/CsvUploadModal'
import { ActiveBlastBanner } from '@/components/dashboard/ActiveBlastBanner'
import { FirstRunChecklist } from '@/components/dashboard/FirstRunChecklist'

export default function OverviewPage() {
  const {
    stats,
    loadRealData,
    rampDay,
    totalRampDays,
    totalWarmupCap,
    warmupSentToday,
    warmupRemainingToday,
    bounceRateYesterday,
    complaintRateYesterday,
    sentYesterday,
    bouncesYesterday,
    complaintsYesterday,
    recentWarmupRollback,
    restingYesterday,
    campaigns,
    firstRunPreviewMode,
  } = useCampaignStore()
  const leadsCount = useLeadsStore((state) => state.leads.length)
  const loadRealLeads = useLeadsStore((state) => state.loadRealData)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false)

  useEffect(() => {
    loadRealData()
    loadRealLeads()

    // Poll while the tab is visible so send counts/ramp status move on their own —
    // this data used to only ever refresh on a manual page reload.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRealData()
      }
    }, 15000)

    return () => clearInterval(interval)
  }, [loadRealData, loadRealLeads])

  const totalAudience = Math.max(
    leadsCount,
    campaigns.reduce((sum, c) => sum + (c.totalLeads || 0), 0)
  )

  const showFirstRun = shouldShowFirstRunChecklist(stats.totalSent, firstRunPreviewMode)

  return (
    <div className="space-y-6 pb-12">
      {/* Onboarding checklist for brand-new tenants, active blast status once sending has started */}
      {showFirstRun ? <FirstRunChecklist /> : <ActiveBlastBanner />}

      {/* Behance 3-Zone Architecture: Left Stack + Center/Right Stack */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Stack: Quick Actions, Active Automations, Reputation Score, Sending IP Reputation */}
        <aside className="w-full lg:w-[320px] shrink-0 space-y-5">
          <QuickActions onImportClick={() => setIsCsvModalOpen(true)} />
          <ActiveAutomationsCard />
          <ReputationGauge
            sent={sentYesterday}
            bounced={bouncesYesterday}
            complaints={complaintsYesterday}
            resting={restingYesterday}
          />
          <IpReputationPanel />
        </aside>

        {/* Center & Right Area: Top 3 Stat Cards, Main Performance Curve, Deliverability & Schedule */}
        <div className="flex-1 w-full space-y-5 min-w-0">
          {/* Top 3 KPI Stat Cards */}
          <BehanceStatCards
            totalSent={stats.totalSent}
            openRate={stats.openRate}
            newSubscribers={totalAudience}
          />

          {/* Main Campaign Performance Multi-Line Chart */}
          <CampaignPerformanceChart />

          {/* Bottom Grid: Deliverability Score + Schedule Campaign Timeline */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DeliverabilityCard
              score={stats.deliverabilityScore}
              spamRate={stats.spamRate}
              bounceRate={stats.bounceRate}
              rampDay={rampDay}
              totalRampDays={totalRampDays}
              dailyCap={totalWarmupCap}
              sentToday={warmupSentToday}
              remainingToday={warmupRemainingToday}
              bounceRateYesterday={bounceRateYesterday}
              complaintRateYesterday={complaintRateYesterday}
              sentYesterday={sentYesterday}
              bouncesYesterday={bouncesYesterday}
              complaintsYesterday={complaintsYesterday}
              recentRollback={recentWarmupRollback}
              restingYesterday={restingYesterday}
            />
            <ScheduleTimeline />
          </div>
        </div>
      </div>

      {/* Deep Analytics Row: Device Breakdown, Top Locations Map, Click Rate Matrix */}
      <ExtendedAnalytics />

      {/* CSV Bulk Importer Modal */}
      <CsvUploadModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
      />
    </div>
  )
}
