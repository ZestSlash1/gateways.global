'use client'

import React from 'react'
import { TrendingUp } from 'lucide-react'

interface ReputationGaugeProps {
  /** Emails the mailboxes sent yesterday (from mailbox_warmup). */
  sent?: number
  /** Bounces and policy blocks recorded against yesterday's sends. */
  bounced?: number
  complaints?: number
  /** Paused mailboxes' numbers, shown as a separate note. */
  resting?: { sent: number; bounces: number; domains: string[] }
}

/**
 * Share of yesterday's sends that weren't bounced or blocked. This card used
 * to show a composite "reputation score" that read 100% whenever campaign
 * history was empty -- including while Gmail was rejecting gateways.global.
 */
export function ReputationGauge({ sent = 0, bounced = 0, resting }: ReputationGaugeProps) {
  const hasData = sent > 0
  // Bounces can arrive a day late, so they can exceed the day's sends.
  const score = hasData ? Math.max(0, Math.min(100, ((sent - Math.min(bounced, sent)) / sent) * 100)) : 0
  const bouncePercent = hasData ? (bounced / sent) * 100 : 0
  // Green at <= 2% bounces (the guard's threshold), amber up to 5%, red above.
  const tone = bouncePercent <= 2 ? ['#6DC786', '#2E8B57', '#1E723D'] : bouncePercent <= 5 ? ['#FBBF24', '#F59E0B', '#D97706'] : ['#FB7185', '#E11D48', '#BE123C']

  // Semi-circle SVG path math
  const radius = 68
  const strokeWidth = 12
  const circumference = Math.PI * radius // 180 deg
  const offset = circumference - (score / 100) * circumference

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Delivery Health
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Yesterday&apos;s (UTC) sends from mailboxes that are sending, not bounced or blocked.
          </p>
        </div>
      </div>

      {/* Score and Good! Status Pill */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-600">Accepted</span>
        <span
          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
            !hasData
              ? 'bg-slate-100 text-slate-500 border-slate-200'
              : bouncePercent <= 2
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {!hasData ? 'No sends yesterday' : bouncePercent <= 2 ? 'Healthy' : 'Bounce breach'}
        </span>
      </div>

      {/* Semi-Circular SVG Gauge Meter */}
      <div className="relative flex flex-col items-center justify-center my-2">
        <svg
          width="180"
          height="105"
          viewBox="0 0 180 105"
          className="overflow-visible"
        >
          <defs>
            {/* Crimson/Magenta to Rose Gradient */}
            <linearGradient id="gaugeGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={tone[0]} />
              <stop offset="50%" stopColor={tone[1]} />
              <stop offset="100%" stopColor={tone[2]} />
            </linearGradient>

            {/* Subtle inner track gradient */}
            <linearGradient id="trackGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--color-slate-100)" />
              <stop offset="100%" stopColor="var(--color-slate-200)" />
            </linearGradient>
          </defs>

          {/* Background Arc */}
          <path
            d="M 20 95 A 70 70 0 0 1 160 95"
            fill="none"
            stroke="url(#trackGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          {/* Dotted secondary guide arc */}
          <path
            d="M 28 95 A 62 62 0 0 1 152 95"
            fill="none"
            stroke="var(--color-slate-300)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />

          {/* Filled Active Score Arc */}
          <path
            d="M 20 95 A 70 70 0 0 1 160 95"
            fill="none"
            stroke="url(#gaugeGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-1000 ease-out"
          />

          {/* Indicator Dot at current point */}
          {hasData && (
          <circle
            cx={90 + 70 * Math.cos(Math.PI * (1 - score / 100))}
            cy={95 - 70 * Math.sin(Math.PI * (1 - score / 100))}
            r="4"
            fill="#BE123C"
            stroke="#FFFFFF"
            strokeWidth="2"
            className="shadow-sm"
          />
          )}
        </svg>

        {/* Center Percentage Display */}
        <div className="absolute bottom-1 flex flex-col items-center">
          <span className="text-2xl font-extrabold tracking-tight" style={{ color: hasData ? tone[1] : '#94A3B8' }}>
            {hasData ? score.toFixed(1) : '—'}
            {hasData && <span className="text-base font-bold text-slate-400">%</span>}
          </span>
        </div>
      </div>

      {/* Footer: the numbers behind the gauge */}
      <div className="mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center gap-2">
        <div className="w-5 h-5 rounded-lg bg-success/20 text-success-strong flex items-center justify-center shrink-0">
          <TrendingUp className="w-3 h-3" />
        </div>
        <p className="text-[10px] text-slate-700 leading-tight">
          {hasData ? (
            <>
              {sent.toLocaleString()} sent · {bounced.toLocaleString()} bounced/blocked ({bouncePercent.toFixed(1)}%).
              Complaints aren&apos;t tracked. A campaign is paused when its own bounces pass 2%.
            </>
          ) : (
            'No sending mailbox sent anything yesterday, so there is nothing to score yet.'
          )}
        </p>
      </div>
      {resting && resting.sent + resting.bounces > 0 && (
        <p className="mt-2 text-[10px] text-slate-500 leading-tight">
          Resting, paused ({resting.domains.join(', ')}): {resting.sent.toLocaleString()} sent ·{' '}
          {resting.bounces.toLocaleString()} bounced/blocked yesterday.
        </p>
      )}
    </div>
  )
}
