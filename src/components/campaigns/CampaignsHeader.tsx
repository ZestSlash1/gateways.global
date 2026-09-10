'use client'

import React, { useMemo } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Plus,
  Send,
  CheckCircle2,
  Eye,
  Radio,
} from 'lucide-react'

interface CampaignsHeaderProps {
  className?: string
}

export const CampaignsHeader = React.forwardRef<HTMLDivElement, CampaignsHeaderProps>(
  ({ className = '' }, ref) => {
    const { campaigns, domain, stats, setBlastModalOpen } = useCampaignStore()

    const metrics = useMemo(() => {
      const activeBlasts = campaigns.filter((c) => c.status === 'running').length
      const pausedBlasts = campaigns.filter((c) => c.status === 'paused').length
      const completedBlasts = campaigns.filter((c) => c.status === 'completed').length

      const totalDispatched = campaigns.reduce((acc, c) => acc + (c.sentCount || 0), 0)
      const totalDelivered = campaigns.reduce((acc, c) => acc + (c.deliveredCount || 0), 0)
      const totalOpened = campaigns.reduce((acc, c) => acc + (c.openedCount || 0), 0)

      const deliveredRate =
        totalDispatched > 0
          ? (totalDelivered / totalDispatched) * 100
          : stats?.deliveredRate ?? 99.2

      const openRate =
        totalDelivered > 0
          ? (totalOpened / totalDelivered) * 100
          : stats?.openRate ?? 46.8

      return {
        activeBlasts,
        pausedBlasts,
        completedBlasts,
        totalDispatched,
        deliveredRate: Math.min(100, Math.max(0, deliveredRate)),
        openRate: Math.min(100, Math.max(0, openRate)),
      }
    }, [campaigns, stats])

    const handleNewBlast = () => {
      setBlastModalOpen(true)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('conduit:open-blast-studio'))
      }
    }

    return (
      <div ref={ref} className={`space-y-6 ${className}`}>
        {/* Header Title and Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Campaigns & Email Blasts
              </h1>
              {metrics.activeBlasts > 0 && (
                <Badge
                  variant="outline"
                  className="bg-emerald-50 text-emerald-700 border-emerald-200 px-2 py-0.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 -ml-3.5" />
                  {metrics.activeBlasts} Active {metrics.activeBlasts === 1 ? 'Blast' : 'Blasts'}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Orchestrate, monitor, and scale outbound dispatch operations for{' '}
              <span className="font-semibold text-slate-700 font-mono">
                {domain || 'gateways.global'}
              </span>
              .
            </p>
          </div>

          <button
            type="button"
            onClick={handleNewBlast}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>New Blast</span>
          </button>
        </div>

        {/* Top Metrics Overview Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Active Blasts */}
          <Card className="card-opaque p-5 rounded-2xl hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Active Blasts</span>
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                <Radio className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono">
                {metrics.activeBlasts}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{metrics.pausedBlasts} paused • {metrics.completedBlasts} completed</span>
            </div>
          </Card>

          {/* Card 2: Total Dispatched */}
          <Card className="card-opaque p-5 rounded-2xl hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Total Dispatched</span>
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                <Send className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono">
                {metrics.totalDispatched.toLocaleString()}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 truncate">
              Across {campaigns.length} total campaigns
            </div>
          </Card>

          {/* Card 3: Aggregate Delivered Rate */}
          <Card className="card-opaque p-5 rounded-2xl hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Delivered Rate</span>
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono">
                {metrics.deliveredRate.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
              <Badge
                variant="outline"
                className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 px-1.5 py-0"
              >
                99%+ Target
              </Badge>
              <span className="text-slate-400">High deliverability</span>
            </div>
          </Card>

          {/* Card 4: Average Open Rate */}
          <Card className="card-opaque p-5 rounded-2xl hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Average Open Rate</span>
              <div className="p-2 rounded-xl bg-violet-50 text-violet-600 border border-violet-100">
                <Eye className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono">
                {metrics.openRate.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
              <Badge
                variant="outline"
                className="text-[10px] bg-violet-50 text-violet-700 border-violet-200 px-1.5 py-0"
              >
                Engaged
              </Badge>
              <span className="text-slate-400">Above benchmark</span>
            </div>
          </Card>
        </div>
      </div>
    )
  }
)

CampaignsHeader.displayName = 'CampaignsHeader'
