'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { ShieldCheck, AlertTriangle, ShieldAlert, HelpCircle } from 'lucide-react'
import type { VisitorReputationSummary } from '@/lib/server/reputation-service'

export interface VisitorReputationCardProps {
  /** Absent when the server couldn't compute it. */
  reputation?: VisitorReputationSummary
  className?: string
}

/**
 * Sender reputation for the visitor view. Every value comes from the server;
 * when something is unknown it says so (this used to fall back to "Good",
 * "0.8% (Low)" and "100% Clean").
 */
export function VisitorReputationCard({ reputation, className = '' }: VisitorReputationCardProps) {
  const status = reputation?.status ?? 'Unavailable'
  const isListed = Boolean(reputation?.ipListed || reputation?.hasActiveBlacklist)
  const isGood = status === 'Good'
  const bounceRate = reputation?.bounceRatePercent ?? null
  const tone = isListed ? 'bad' : isGood ? 'good' : status === 'Needs Attention' ? 'warn' : 'neutral'

  const toneClasses = {
    good: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    bad: 'bg-rose-50 text-rose-700 border border-rose-200',
    warn: 'bg-amber-50 text-amber-700 border border-amber-200',
    neutral: 'bg-slate-100 text-slate-600 border border-slate-200',
  }[tone]

  const summary = !reputation
    ? "Reputation couldn't be loaded."
    : isListed
      ? 'The sending IP is on at least one blocklist.'
      : status === 'No sends'
        ? 'No mail was sent from these mailboxes yesterday or today, so there is nothing to score yet.'
        : status === 'Needs Attention'
          ? 'Bounces are above the healthy range.'
          : 'Bounces are within the healthy range and the sending IP is not blocklisted.'

  return (
    <Card className={`card-opaque relative overflow-hidden rounded-2xl p-5 border border-slate-200/80 shadow-sm ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              tone === 'good'
                ? 'bg-emerald-600 text-white'
                : tone === 'bad'
                  ? 'bg-rose-600 text-white'
                  : tone === 'warn'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200 text-slate-600'
            }`}
          >
            {tone === 'good' ? (
              <ShieldCheck className="w-5 h-5" />
            ) : tone === 'bad' ? (
              <ShieldAlert className="w-5 h-5" />
            ) : tone === 'warn' ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <HelpCircle className="w-5 h-5" />
            )}
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900">Sender Reputation</h4>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${toneClasses}`}>
                {status}
              </span>
            </div>
            <p className="text-xs text-slate-500">{summary}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/60 text-[11px] leading-tight">
            <span className="text-slate-400 block text-[9px] uppercase font-bold">Bounces (yesterday + today)</span>
            <span className="font-mono font-bold text-slate-800">
              {bounceRate === null ? 'No sends' : `${bounceRate.toFixed(1)}%`}
            </span>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/60 text-[11px] leading-tight">
            <span className="text-slate-400 block text-[9px] uppercase font-bold">IP blocklists</span>
            <span className="font-mono font-bold text-slate-800">
              {!reputation
                ? 'Unknown'
                : isListed
                  ? 'Listed'
                  : reputation.ipCheckIncomplete
                    ? 'Not listed (some checks failed)'
                    : 'Not listed'}
            </span>
          </div>
        </div>
      </div>
    </Card>
  )
}
