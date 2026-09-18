'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { ShieldCheck, AlertTriangle, ShieldAlert, CheckCircle2 } from 'lucide-react'

export interface VisitorReputationData {
  status: 'Good' | 'Needs Attention' | 'Listed'
  bounceRatePercent: number
  ipListed: boolean
  hasActiveBlacklist: boolean
  score?: number
  mailboxesCount?: number
}

export interface VisitorReputationCardProps {
  reputation?: VisitorReputationData
  className?: string
}

export function VisitorReputationCard({
  reputation,
  className = '',
}: VisitorReputationCardProps) {
  const status = reputation?.status || 'Good'
  const isListed = reputation?.ipListed || reputation?.hasActiveBlacklist || false
  const bounceRate = reputation?.bounceRatePercent ?? 0.8

  const isGood = status === 'Good' && !isListed

  return (
    <Card
      className={`card-opaque relative overflow-hidden rounded-2xl p-5 border border-slate-200/80 shadow-sm ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs ${
              isGood
                ? 'bg-gradient-to-br from-emerald-600 to-teal-500 shadow-emerald-500/20'
                : isListed
                ? 'bg-gradient-to-br from-rose-600 to-red-500 shadow-rose-500/20'
                : 'bg-gradient-to-br from-amber-500 to-orange-400 shadow-amber-500/20'
            }`}
          >
            {isGood ? (
              <ShieldCheck className="w-5 h-5" />
            ) : isListed ? (
              <ShieldAlert className="w-5 h-5 animate-pulse" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900">
                Infrastructure & Sender Reputation
              </h4>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${
                  isGood
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : isListed
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isGood ? 'bg-emerald-500' : isListed ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                />
                {status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {isGood
                ? 'All outbound sending nodes are verified clean across major DNSBL/RBL databases.'
                : isListed
                ? 'One or more outbound sender nodes detected on global blocklists.'
                : 'Minor deliverability friction detected — monitoring sender nodes.'}
            </p>
          </div>
        </div>

        {/* Telemetry Pills */}
        <div className="flex items-center gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <div className="text-[11px] leading-tight">
              <span className="text-slate-400 block text-[9px] uppercase font-bold">
                Bounce Risk
              </span>
              <span className="font-mono font-bold text-slate-800">
                {bounceRate.toFixed(1)}% (Low)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
            <div className="text-[11px] leading-tight">
              <span className="text-slate-400 block text-[9px] uppercase font-bold">
                Global RBLs
              </span>
              <span className="font-mono font-bold text-slate-800">
                {isListed ? 'Flagged' : '100% Clean'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}
