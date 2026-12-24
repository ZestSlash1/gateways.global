'use client'

import React, { useMemo } from 'react'
import Link from 'next/link'
import { Maximize2 } from 'lucide-react'
import { useLeadsStore } from '@/lib/leads-store'
import { useCampaignStore } from '@/lib/campaign-store'

type ProviderId = 'google' | 'microsoft' | 'yahoo' | 'apple' | 'custom'

const PROVIDERS: { id: ProviderId; label: string; color: string }[] = [
  { id: 'google', label: 'Gmail', color: '#3382F9' },
  { id: 'microsoft', label: 'Outlook / Hotmail', color: '#72A7FA' },
  { id: 'yahoo', label: 'Yahoo / AOL', color: '#8B5CF6' },
  { id: 'apple', label: 'iCloud', color: '#94A3B8' },
  { id: 'custom', label: 'Custom domains', color: '#FBAF4D' },
]

const PROVIDER_DOMAINS: Record<string, ProviderId> = {
  'gmail.com': 'google',
  'googlemail.com': 'google',
  'outlook.com': 'microsoft',
  'hotmail.com': 'microsoft',
  'hotmail.co.uk': 'microsoft',
  'live.com': 'microsoft',
  'msn.com': 'microsoft',
  'yahoo.com': 'yahoo',
  'yahoo.co.uk': 'yahoo',
  'ymail.com': 'yahoo',
  'rocketmail.com': 'yahoo',
  'aol.com': 'yahoo',
  'icloud.com': 'apple',
  'me.com': 'apple',
  'mac.com': 'apple',
}

function providerForEmail(email: string): ProviderId {
  const domain = email.split('@')[1]?.toLowerCase().trim() || ''
  return PROVIDER_DOMAINS[domain] ?? 'custom'
}

interface ExtendedAnalyticsProps {
  /**
   * 'pair': its own two-column row. 'items': the two cards become items of the
   * parent grid (display: contents), so the page can place them.
   */
  layout?: 'pair' | 'items'
}

export function ExtendedAnalytics({ layout = 'pair' }: ExtendedAnalyticsProps = {}) {
  const { leads, loaded: leadsLoaded } = useLeadsStore()
  const { campaigns } = useCampaignStore()

  // Provider split by address domain. Consumer domains map to their provider
  // directly; custom (business) domains are shown as their own bucket rather
  // than guessed, since they can be hosted anywhere.
  const providerSplit = useMemo(() => {
    const counts = new Map<ProviderId, number>()
    for (const lead of leads) {
      const id = providerForEmail(lead.email)
      counts.set(id, (counts.get(id) || 0) + 1)
    }
    const total = leads.length
    const rows = PROVIDERS.map((p) => {
      const count = counts.get(p.id) || 0
      return { ...p, count, percent: total > 0 ? Math.round((count / total) * 100) : 0 }
    }).filter((r) => r.count > 0)
    return { total, rows }
  }, [leads])

  // Clicks are recorded for every campaign (tracked links). Replies are read
  // out of the sending mailboxes every 15 minutes by the reply scanner:
  // people who wrote back, not autoresponders.
  const totalDelivered = useMemo(() => campaigns.reduce((acc, c) => acc + (c.deliveredCount || 0), 0), [campaigns])
  const totalClicks = useMemo(() => campaigns.reduce((acc, c) => acc + (c.clickedCount || 0), 0), [campaigns])
  const totalReplies = useMemo(() => campaigns.reduce((acc, c) => acc + (c.repliedCount || 0), 0), [campaigns])
  const clickRate = totalDelivered > 0 ? Math.round((totalClicks / totalDelivered) * 1000) / 10 : null
  const replyRate = totalDelivered > 0 ? Math.round((totalReplies / totalDelivered) * 1000) / 10 : null

  return (
    <div className={layout === 'items' ? 'contents' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
      {/* 1. Mailbox provider split */}
      <div className="dispatch-card p-5 flex flex-col justify-between" data-testid="provider-split-card">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Mailbox Providers
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Where your leads&apos; inboxes are hosted (by address domain, all leads). Each provider filters differently.
            </p>
          </div>
          <Link
            href="/leads"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            title="Leads"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </Link>
        </div>

        {!leadsLoaded ? (
          <p className="text-xs text-slate-400">Loading leads…</p>
        ) : providerSplit.total === 0 ? (
          <p className="text-xs text-slate-500">No leads yet.</p>
        ) : (
          <div className="space-y-3">
            {providerSplit.rows.map((row) => (
              <div key={row.id}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">{row.label}</span>
                  <span className="font-bold text-slate-900">
                    {row.percent}%{' '}
                    <span className="font-normal text-slate-400">({row.count.toLocaleString()})</span>
                  </span>
                </div>
                <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden p-0.5 flex">
                  <div
                    className="h-full rounded-sm transition-all duration-500"
                    style={{ width: `${row.percent}%`, backgroundColor: row.color }}
                  />
                  <div className="flex-1 striped-bar-pattern" />
                </div>
              </div>
            ))}
            <p className="text-[10px] text-slate-400 pt-1">
              Custom domains can be hosted by any provider, including Google Workspace or Microsoft 365.
            </p>
          </div>
        )}
      </div>

      {/* Engagement: clicks and replies */}
      <div className="dispatch-card p-5 flex flex-col justify-between">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">Engagement</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">All campaigns that still exist.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 my-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Link clicks</div>
            <div className="text-2xl font-extrabold tracking-tight text-slate-900">{totalClicks.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500">
              {clickRate === null ? 'No delivered emails yet' : `${clickRate}% of ${totalDelivered.toLocaleString()} delivered`}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Replies</div>
            <div className="text-2xl font-extrabold tracking-tight text-slate-900">{totalReplies.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500">
              {replyRate === null ? 'No delivered emails yet' : `${replyRate}% of ${totalDelivered.toLocaleString()} delivered`}
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-2 font-medium">
          Clicks: unique recipients who clicked a tracked link (security scanners that pre-click links can inflate it). Replies: leads who wrote back, excluding out-of-office autoresponders; checked every 15 minutes.
        </p>
      </div>
    </div>
  )
}

