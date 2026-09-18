'use client'

import React, { useState, useEffect } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { useLeadsStore } from '@/lib/leads-store'
import { QuickActions } from '@/components/dashboard/QuickActions'
import { ActiveAutomationsCard } from '@/components/dashboard/ActiveAutomationsCard'
import { ReputationGauge } from '@/components/dashboard/ReputationGauge'
import { BehanceStatCards } from '@/components/dashboard/BehanceStatCards'
import { CampaignPerformanceChart } from '@/components/dashboard/CampaignPerformanceChart'
import { DeliverabilityCard } from '@/components/dashboard/DeliverabilityCard'
import { ScheduleTimeline } from '@/components/dashboard/ScheduleTimeline'
import { ExtendedAnalytics } from '@/components/dashboard/ExtendedAnalytics'
import { CsvUploadModal } from '@/components/leads/CsvUploadModal'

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
    campaigns,
  } = useCampaignStore()
  const leadsCount = useLeadsStore((state) => state.leads.length)
  const loadRealLeads = useLeadsStore((state) => state.loadRealData)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false)

  useEffect(() => {
    loadRealData()
    loadRealLeads()
  }, [loadRealData, loadRealLeads])

  const totalAudience = Math.max(
    leadsCount,
    campaigns.reduce((sum, c) => sum + (c.totalLeads || 0), 0)
  )

  return (
    <div className="space-y-6 pb-12">
      {/* Behance 3-Zone Architecture: Left Stack + Center/Right Stack */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Stack: Quick Actions, Active Automations, Reputation Score */}
        <aside className="w-full lg:w-[320px] shrink-0 space-y-5">
          <QuickActions onImportClick={() => setIsCsvModalOpen(true)} />
          <ActiveAutomationsCard />
          <ReputationGauge score={stats.reputationScore} />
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
