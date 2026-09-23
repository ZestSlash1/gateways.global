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

export function ExtendedAnalytics() {
  const { leads } = useLeadsStore()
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

  // Response rate from campaigns
  const totalSent = useMemo(() => campaigns.reduce((acc, c) => acc + c.sentCount, 0), [campaigns])
  const totalReplies = useMemo(() => campaigns.reduce((acc, c) => acc + c.repliedCount, 0), [campaigns])
  const responseRate = useMemo(() => {
    if (totalSent === 0) return 0.0
    return Math.round((totalReplies / totalSent) * 1000) / 10
  }, [totalSent, totalReplies])

  const activeDotsCount = useMemo(() => {
    if (totalSent === 0) return 0
    return Math.max(1, Math.min(50, Math.round((responseRate / 100) * 50)))
  }, [totalSent, responseRate])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. Mailbox provider split */}
      <div className="dispatch-card p-5 flex flex-col justify-between" data-testid="provider-split-card">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Mailbox Providers
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Where your leads&apos; inboxes are hosted. Each provider filters differently.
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

        {providerSplit.total === 0 ? (
          <p className="text-xs text-slate-500">Import leads to see which providers you&apos;re sending into.</p>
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

      {/* 3. Click Rate Waffle Matrix Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Response Engagement
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Inbound response conversion density.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-[#E8F8EE] text-[#2E8B57] text-xs font-bold border border-[#6DC786]/20">
            {responseRate}% CRT
          </span>
        </div>

        <div className="flex items-center justify-between my-2">
          <div>
            <span className="text-xs font-bold text-[#2E8B57]">
              {totalReplies > 0 ? `${totalReplies} replies logged` : 'Awaiting responses'}
            </span>
            <div className="text-3xl font-extrabold tracking-tight text-slate-900">
              {responseRate}%
            </div>
          </div>

          {/* Waffle / Dot Matrix (10 x 5 grid of dots) */}
          <div className="grid grid-cols-10 gap-1 p-2 bg-slate-50 rounded-xl border border-slate-100">
            {Array.from({ length: 50 }).map((_, i) => {
              const isActive = i < activeDotsCount
              return (
                <div
                  key={i}
                  className={`w-1.5 h-1.5 rounded-xs transition-colors ${
                    isActive ? 'bg-[#2E8B57]' : 'bg-slate-200'
                  }`}
                />
              )
            })}
          </div>
        </div>

        <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-2 font-medium">
          {totalSent > 0
            ? `${totalSent.toLocaleString()} emails sent across active gateways.global pools.`
            : 'Dispatch your first blast to track engagement telemetry.'}
        </p>
      </div>
    </div>
  )
}

