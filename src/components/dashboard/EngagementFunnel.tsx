'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { useCampaignStore } from '@/lib/campaign-store'
import { Send, CheckCheck, Eye, MousePointerClick, MessageSquareQuote } from 'lucide-react'

export const EngagementFunnel = React.forwardRef<HTMLDivElement>((_, ref) => {
  const { stats } = useCampaignStore()

  const funnelItems = [
    {
      label: 'Sent Volume',
      count: stats.totalSent,
      rate: '100%',
      width: '100%',
      icon: Send,
      color: 'bg-indigo-600',
    },
    {
      label: 'Delivered',
      count: Math.round(stats.totalSent * (stats.deliveredRate / 100)),
      rate: `${stats.deliveredRate}%`,
      width: `${stats.deliveredRate}%`,
      icon: CheckCheck,
      color: 'bg-indigo-500',
    },
    {
      label: 'Opened',
      count: Math.round(stats.totalSent * (stats.openRate / 100)),
      rate: `${stats.openRate}%`,
      width: `${stats.openRate}%`,
      icon: Eye,
      color: 'bg-sky-500',
    },
    {
      label: 'Clicked',
      count: Math.round(stats.totalSent * (stats.clickRate / 100)),
      rate: `${stats.clickRate}%`,
      width: `${Math.max(stats.clickRate * 1.5, 18)}%`,
      icon: MousePointerClick,
      color: 'bg-teal-500',
    },
    {
      label: 'Replied / Converted',
      count: Math.round(stats.totalSent * (stats.replyRate / 100)),
      rate: `${stats.replyRate}%`,
      width: `${Math.max(stats.replyRate * 2.2, 14)}%`,
      icon: MessageSquareQuote,
      color: 'bg-emerald-500',
    },
  ]

  return (
    <Card ref={ref} className="card-opaque p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Pipeline Engagement Funnel
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            End-to-end recipient conversion through warmup verification.
          </p>
        </div>
        <span className="text-xs font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
          {stats.replyRate}% Reply Rate
        </span>
      </div>

      <div className="space-y-3.5 pt-2">
        {funnelItems.map((item) => {
          const Icon = item.icon

          return (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5 text-slate-500" />
                  <span className="font-medium text-slate-700">{item.label}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-slate-900 font-mono">
                    {item.count.toLocaleString()}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 w-12 text-right">
                    {item.rate}
                  </span>
                </div>
              </div>

              {/* Funnel Bar */}
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden p-0.5 border border-slate-200/50">
                <div
                  className={`h-full rounded-full transition-all duration-700 ease-out ${item.color}`}
                  style={{ width: item.width }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
})

EngagementFunnel.displayName = 'EngagementFunnel'
