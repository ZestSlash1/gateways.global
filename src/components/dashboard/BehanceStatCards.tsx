'use client'

import React from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { SEND_HISTORY_START, STATS_WINDOW_DAYS } from '@/lib/campaign-store'

interface BehanceStatCardsProps {
  /** Campaign data has loaded at least once. */
  loaded: boolean
  /** Campaign sends in the last STATS_WINDOW_DAYS UTC days (send_stats). */
  totalSent: number
  bounced: number
  /** Unique opens / sends over campaigns with open tracking on; null when none had it on. */
  openRate: number | null
  leadsCount: number
  leadsLoaded: boolean
}

const historyStartLabel = new Date(`${SEND_HISTORY_START}T00:00:00Z`).toLocaleDateString('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

function StatCard({
  title,
  href,
  value,
  children,
}: {
  title: string
  href: string
  value: string
  children: React.ReactNode
}) {
  return (
    <div className="dispatch-card p-5 flex flex-col justify-between group">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">{title}</span>
        <Link
          href={href}
          className="w-6 h-6 rounded-full bg-slate-100/70 hover:bg-[#3382F9] hover:text-white text-slate-400 flex items-center justify-center transition-colors"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      <div className="mt-4">
        <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{value}</div>
        <div className="mt-1.5 text-[11px] leading-snug text-slate-500">{children}</div>
      </div>
    </div>
  )
}

export function BehanceStatCards({
  loaded,
  totalSent,
  bounced,
  openRate,
  leadsCount,
  leadsLoaded,
}: BehanceStatCardsProps) {
  const bouncePct = totalSent > 0 ? ((bounced / totalSent) * 100).toFixed(1) : null

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <StatCard title="Emails Sent" href="/campaigns" value={loaded ? totalSent.toLocaleString() : '—'}>
        Campaign sends, last {STATS_WINDOW_DAYS} days (UTC).{' '}
        {loaded && totalSent > 0
          ? `${bounced.toLocaleString()} bounced or rejected (${bouncePct}%).`
          : `Per-day history is recorded from ${historyStartLabel}.`}
      </StatCard>

      <StatCard
        title="Open Rate"
        href="/analytics"
        value={!loaded ? '—' : openRate === null ? 'Off' : `${openRate.toFixed(1)}%`}
      >
        {openRate === null
          ? 'No campaign has open tracking on (it is opt-in per campaign; the pixel can hurt inbox placement).'
          : 'Unique opens ÷ sends, only for campaigns with open tracking on. Apple Mail and image blocking skew it.'}
      </StatCard>

      <StatCard title="Leads" href="/leads" value={leadsLoaded ? leadsCount.toLocaleString() : '—'}>
        Contacts in your lead list (any status).
      </StatCard>
    </div>
  )
}
