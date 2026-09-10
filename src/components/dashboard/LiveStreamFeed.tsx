'use client'

import React, { useMemo } from 'react'
import { Card } from '@/components/ui/card'
import { useCampaignStore, type BlastEvent } from '@/lib/campaign-store'
import {
  Send,
  Eye,
  CheckCheck,
  MessageSquare,
  AlertCircle,
  Activity,
  Terminal,
  Clock,
  Radio,
} from 'lucide-react'

interface LiveStreamFeedProps {
  className?: string
}

export function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return email
  const [local, domain] = email.split('@')
  if (local.length <= 2) {
    return `${local[0] || ''}***@${domain}`
  }
  const first = local[0]
  const last = local[local.length - 1]
  return `${first}***${last}@${domain}`
}

const fallbackEvents: BlastEvent[] = [
  {
    id: 'sim-1',
    type: 'sent',
    recipient: 'dave@acmecorp.io',
    mailbox: 'alex@gateways.global',
    timestamp: 'Just now',
    campaignName: 'Q3 Enterprise Outreach',
  },
  {
    id: 'sim-2',
    type: 'opened',
    recipient: 'elena@vanguardtech.co',
    mailbox: 'enterprise@gateways.global',
    timestamp: '1m ago',
    campaignName: 'Q3 Enterprise Outreach',
  },
  {
    id: 'sim-3',
    type: 'replied',
    recipient: 'marcus@hypergrowth.com',
    mailbox: 'alex@gateways.global',
    timestamp: '2m ago',
    campaignName: 'Q3 Enterprise Outreach',
  },
  {
    id: 'sim-4',
    type: 'delivered',
    recipient: 'sarah@finscale.org',
    mailbox: 'sarah.m@gateways.global',
    timestamp: '3m ago',
    campaignName: 'Q3 Enterprise Outreach',
  },
]

export const LiveStreamFeed = React.forwardRef<HTMLDivElement, LiveStreamFeedProps>(
  ({ className = '' }, ref) => {
    const { recentEvents, campaigns, activeCampaignId } = useCampaignStore()

    const eventsToDisplay = useMemo(() => {
      return recentEvents && recentEvents.length > 0 ? recentEvents : fallbackEvents
    }, [recentEvents])

    const activeCampaign = useMemo(() => {
      if (activeCampaignId) {
        const found = campaigns.find((c) => c.id === activeCampaignId)
        if (found && (found.status === 'running' || found.status === 'paused')) return found
      }
      return (
        campaigns.find((c) => c.status === 'running') ||
        campaigns.find((c) => c.status === 'paused') ||
        null
      )
    }, [campaigns, activeCampaignId])

    const isBlasting = Boolean(activeCampaign && activeCampaign.status === 'running')

    const getEventBadge = (type: BlastEvent['type']) => {
      switch (type) {
        case 'delivered':
          return {
            label: 'DELIVERED',
            icon: CheckCheck,
            classes: 'bg-teal-50 text-teal-700 border-teal-200',
            iconClass: 'text-teal-600',
          }
        case 'opened':
          return {
            label: 'OPENED',
            icon: Eye,
            classes: 'bg-purple-50 text-purple-700 border-purple-200',
            iconClass: 'text-purple-600',
          }
        case 'replied':
          return {
            label: 'REPLIED',
            icon: MessageSquare,
            classes: 'bg-cyan-50 text-cyan-700 border-cyan-200',
            iconClass: 'text-cyan-600',
          }
        case 'bounced':
          return {
            label: 'BOUNCED',
            icon: AlertCircle,
            classes: 'bg-rose-50 text-rose-700 border-rose-200',
            iconClass: 'text-rose-600',
          }
        case 'sent':
        default:
          return {
            label: 'DISPATCHED',
            icon: Send,
            classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
            iconClass: 'text-indigo-600',
          }
      }
    }

    return (
      <Card ref={ref} className={`card-opaque rounded-2xl p-5 space-y-4 ${className}`}>
        {/* Terminal Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center text-emerald-400 shadow-xs">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Live Dispatch Stream
                </h3>
                <span className="relative flex h-2 w-2">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isBlasting ? 'bg-emerald-400' : 'bg-indigo-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isBlasting ? 'bg-emerald-500' : 'bg-indigo-500'
                    }`}
                  />
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Real-time delivery & engagement telemetry logs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">
              <Radio className="w-3 h-3 text-emerald-500 animate-pulse" />
              SOCKET LIVE
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-50 text-slate-500 border border-slate-200">
              {eventsToDisplay.length} events
            </span>
          </div>
        </div>

        {/* Stream Event List */}
        <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
          {eventsToDisplay.map((event, index) => {
            const badge = getEventBadge(event.type)
            const Icon = badge.icon
            const isNewest = index === 0

            return (
              <div
                key={event.id || `${event.recipient}-${index}`}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl border transition-all duration-300 ${
                  isNewest
                    ? 'bg-emerald-50/30 border-emerald-300/80 shadow-xs ring-1 ring-emerald-500/10'
                    : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-50'
                }`}
              >
                {/* Left: Status Badge & Masked Recipient */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border shrink-0 ${badge.classes}`}
                  >
                    <Icon className="w-3 h-3" />
                    {badge.label}
                  </span>

                  <span className="font-mono text-xs font-semibold text-slate-800 truncate">
                    {maskEmail(event.recipient)}
                  </span>
                </div>

                {/* Right: Assigned Mailbox & Timestamp */}
                <div className="flex items-center gap-2.5 text-[11px] text-slate-500 shrink-0 self-end sm:self-auto">
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200/80 text-slate-600 max-w-[160px] truncate hidden md:inline-block">
                    via {event.mailbox}
                  </span>

                  <span className="flex items-center gap-1 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                    <Clock className="w-3 h-3 text-slate-300" />
                    {event.timestamp}
                  </span>

                  {isNewest && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>
    )
  }
)

LiveStreamFeed.displayName = 'LiveStreamFeed'
