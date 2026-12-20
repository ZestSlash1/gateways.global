'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight, Plus, RefreshCw, Upload } from 'lucide-react'
import { STATS_WINDOW_DAYS, useCampaignStore } from '@/lib/campaign-store'
import { useLeadsStore } from '@/lib/leads-store'
import { useCampaignRefresh } from '@/lib/hooks/useOperationalData'
import { shouldShowFirstRunChecklist } from '@/lib/first-run'
import { IpReputationPanel } from '@/components/dashboard/IpReputationPanel'
import { CampaignPerformanceChart } from '@/components/dashboard/CampaignPerformanceChart'
import { DeliverabilityCard } from '@/components/dashboard/DeliverabilityCard'
import { ExtendedAnalytics } from '@/components/dashboard/ExtendedAnalytics'
import { CsvUploadModal } from '@/components/leads/CsvUploadModal'
import { ActiveBlastBanner } from '@/components/dashboard/ActiveBlastBanner'
import { FirstRunChecklist } from '@/components/dashboard/FirstRunChecklist'
import { Operations } from '@/components/dashboard/Operations'

export default function OverviewPage() {
  const {
    stats, rampDay, totalWarmupCap, warmupSentToday, warmupRemainingToday,
    bounceRateYesterday, complaintRateYesterday, sentYesterday, bouncesYesterday,
    complaintsYesterday, recentWarmupRollback, restingYesterday, campaigns, mailboxes,
    loaded, setActiveCampaignId,
  } = useCampaignStore()
  const loadRealLeads = useLeadsStore(state => state.loadRealData)
  const leadError = useLeadsStore(state => state.loadError)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false)
  const health = useCampaignRefresh()

  useEffect(() => { void loadRealLeads() }, [loadRealLeads])

  const showFirstRun = shouldShowFirstRunChecklist(campaigns.length, loaded)
  const pool = mailboxes.filter(m => m.status !== 'paused')
  const targetCap = Math.max(0, ...pool.map(m => m.targetCap || 0))
  const sending = campaigns.filter(c => c.status === 'running')
  const active = [...sending, ...campaigns.filter(c => c.status === 'paused')]
  const format = (n: number) => loaded ? n.toLocaleString() : '—'

  return (
    <div className="ops-page">
      <header className="ops-heading">
        <div>
          <h1>Overview</h1>
          <p>{health.at ? 'Campaigns updated ' + new Date(health.at).toLocaleTimeString() + ' · ' : ''}Refreshes every 15 seconds while open</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className="ops-button" onClick={() => setIsCsvModalOpen(true)}>
            <Upload size={15} />Import leads
          </button>
          <Link href="/campaigns/new" className="ops-button" data-variant="primary"><Plus size={16} />New campaign</Link>
        </div>
      </header>
      {health.error && (
        <div role="alert" className="ops-notice flex items-center gap-2 justify-between flex-wrap" data-tone="danger">
          <span>Campaign and mailbox data {loaded ? 'may be stale' : 'unavailable'}. {health.error}</span>
          <button type="button" className="ops-link" onClick={health.refresh}><RefreshCw size={14} />Retry</button>
        </div>
      )}
      {recentWarmupRollback?.occurred && (
        <div className="ops-notice" data-tone="warning" role="alert">
          A mailbox cap fell in the last 48 hours. {recentWarmupRollback.reason} <Link href="/audit" className="ops-link">Review changes <ArrowRight size={14} /></Link>
        </div>
      )}
      <dl className="ops-metrics" aria-busy={!loaded && !health.error}>
        <div><dt>Sending now</dt><dd>{format(sending.length)}</dd><small>{format(active.length - sending.length)} paused campaigns</small></div>
        <div><dt>Sent today</dt><dd>{format(warmupSentToday)}</dd><small>Of {format(totalWarmupCap)} across the active pool</small></div>
        <div><dt>Capacity left</dt><dd>{format(warmupRemainingToday)}</dd><small>Until midnight UTC</small></div>
        <div><dt>Campaign sends</dt><dd>{format(stats.totalSent)}</dd><small>Last {STATS_WINDOW_DAYS} days · UTC</small></div>
        <div><dt>Bounce rate</dt><dd>{loaded && stats.totalSent ? ((stats.bounced / stats.totalSent) * 100).toFixed(2) + '%' : '—'}</dd><small>{format(stats.bounced)} bounces in {STATS_WINDOW_DAYS} days</small></div>
      </dl>
      <Operations />
      {loaded && (
        <>
          {showFirstRun && <FirstRunChecklist />}
          {active.length > 1 && (
            <section className="ops-panel">
              <div className="ops-panel-head"><h2>Campaign activity</h2><Link className="ops-link" href="/campaigns">All campaigns <ArrowRight size={14} /></Link></div>
              <div className="divide-y">
                {active.map(c => (
                  <div key={c.id} className="ops-body flex items-center flex-wrap justify-between gap-2 text-sm">
                    <Link className="ops-link break-all" href={'/campaigns/' + c.id}>{c.name}</Link>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="ops-status capitalize" data-tone={c.status === 'running' ? 'info' : 'warning'}>{c.status}</span>
                      {c.sentCount.toLocaleString()} of {c.totalLeads.toLocaleString()} sent
                      <button type="button" className="ops-button" onClick={() => setActiveCampaignId(c.id)}>Controls</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {active.length > 0 && <ActiveBlastBanner />}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <CampaignPerformanceChart />
            <DeliverabilityCard rampDay={rampDay} targetCap={targetCap || undefined}
              mailboxCaps={pool.map(m => m.dailyLimit)} dailyCap={totalWarmupCap} sentToday={warmupSentToday}
              remainingToday={warmupRemainingToday} bounceRateYesterday={bounceRateYesterday}
              complaintRateYesterday={complaintRateYesterday} sentYesterday={sentYesterday}
              bouncesYesterday={bouncesYesterday} complaintsYesterday={complaintsYesterday}
              recentRollback={recentWarmupRollback} restingYesterday={restingYesterday} />
          </div>
        </>
      )}
      <IpReputationPanel />
      {leadError && <p className="ops-notice" role="alert" data-tone="danger">Lead analytics unavailable. {leadError}</p>}
      {loaded && !leadError && <ExtendedAnalytics />}
      <CsvUploadModal isOpen={isCsvModalOpen} onClose={() => setIsCsvModalOpen(false)} />
    </div>
  )
}
