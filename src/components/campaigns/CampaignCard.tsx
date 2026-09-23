'use client'

import React, { useState, useMemo } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import {
  Play,
  Pause,
  Square,
  MoreVertical,
  CheckCircle2,
  Eye,
  MessageSquare,
  AlertTriangle,
  Globe,
  Sliders,
  Mail,
  Calendar,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  Server,
  Zap,
  Info,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface CampaignCardProps {
  campaign: Campaign
  className?: string
}

export const CampaignCard = React.forwardRef<HTMLDivElement, CampaignCardProps>(
  ({ campaign, className = '' }, ref) => {
    const {
      pauseCampaign,
      resumeCampaign,
      cancelCampaign,
      deleteCampaign,
      fireBlast,
      mailboxes,
    } = useCampaignStore()

    const [isDetailsOpen, setIsDetailsOpen] = useState(false)
    const [confirmCancel, setConfirmCancel] = useState(false)

    const {
      id,
      name,
      domain,
      subject,
      bodyTemplate,
      status,
      totalLeads,
      sentCount,
      deliveredCount,
      openedCount,
      repliedCount,
      bouncedCount,
      throttling,
      createdAt,
    } = campaign

    // Progress calculations
    const progressPercent = useMemo(() => {
      if (!totalLeads || totalLeads <= 0) return 0
      return Math.min(100, Math.max(0, Math.round((sentCount / totalLeads) * 100)))
    }, [sentCount, totalLeads])

    // Metric rates
    const deliveredRate = useMemo(() => {
      if (sentCount <= 0) return '—'
      return ((deliveredCount / sentCount) * 100).toFixed(1) + '%'
    }, [deliveredCount, sentCount])

    const openRate = useMemo(() => {
      if (deliveredCount <= 0 && sentCount <= 0) return '—'
      const base = deliveredCount > 0 ? deliveredCount : sentCount
      return ((openedCount / base) * 100).toFixed(1) + '%'
    }, [openedCount, deliveredCount, sentCount])

    const replyRate = useMemo(() => {
      if (deliveredCount <= 0 && sentCount <= 0) return '—'
      const base = deliveredCount > 0 ? deliveredCount : sentCount
      return ((repliedCount / base) * 100).toFixed(1) + '%'
    }, [repliedCount, deliveredCount, sentCount])

    const bounceRate = useMemo(() => {
      if (sentCount <= 0) return '0.0%'
      return ((bouncedCount / sentCount) * 100).toFixed(1) + '%'
    }, [bouncedCount, sentCount])

    // Throttle description
    const throttleSummary = useMemo(() => {
      const min = throttling?.minDelaySeconds ?? 20
      const max = throttling?.maxDelaySeconds ?? 45
      const mbCount = throttling?.selectedMailboxes?.length || 1
      return `${min}-${max}s jitter • ${mbCount} ${mbCount === 1 ? 'mailbox' : 'mailboxes'}`
    }, [throttling])

    // Mailbox details resolution
    const assignedMailboxList = useMemo(() => {
      const emails = throttling?.selectedMailboxes || []
      return emails.map((email) => {
        const found = mailboxes.find((m) => m.email === email)
        return {
          email,
          healthScore: found?.healthScore ?? 99.0,
          dailyLimit: found?.dailyLimit ?? 250,
          sentToday: found?.sentToday ?? 0,
        }
      })
    }, [throttling, mailboxes])

    // Status Badge config
    const renderStatusBadge = () => {
      switch (status) {
        case 'running':
          return (
            <Badge
              variant="outline"
              className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 px-2.5 py-0.5"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
              Running
            </Badge>
          )
        case 'paused':
          return (
            <Badge
              variant="outline"
              className="bg-amber-50 text-amber-700 border-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 px-2.5 py-0.5"
            >
              <Pause className="w-3 h-3 fill-current" />
              Paused
            </Badge>
          )
        case 'completed':
          return (
            <Badge
              variant="outline"
              className="bg-indigo-50 text-indigo-700 border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 px-2.5 py-0.5"
            >
              <CheckCircle2 className="w-3 h-3" />
              Completed
            </Badge>
          )
        case 'draft':
        default:
          return (
            <Badge
              variant="outline"
              className="bg-slate-100 text-slate-600 border-slate-200 text-xs font-medium inline-flex items-center gap-1 px-2.5 py-0.5"
            >
              Draft
            </Badge>
          )
      }
    }

    const handleAction = (e: React.MouseEvent) => {
      e.stopPropagation()
      if (status === 'running') {
        pauseCampaign(id)
      } else if (status === 'paused') {
        resumeCampaign(id)
      } else if (status === 'draft') {
        fireBlast(id).catch((err) => window.alert(err instanceof Error ? err.message : String(err)))
      }
    }

    const handleCancel = (e: React.MouseEvent) => {
      e.stopPropagation()
      if (!confirmCancel) {
        setConfirmCancel(true)
        setTimeout(() => setConfirmCancel(false), 4000)
        return
      }
      setConfirmCancel(false)
      cancelCampaign(id)
    }

    const formattedDate = useMemo(() => {
      if (!createdAt) return 'Recently'
      try {
        return new Date(createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      } catch {
        return 'Recently'
      }
    }, [createdAt])

    return (
      <>
        <Card
          ref={ref}
          className={`card-opaque p-5 rounded-2xl transition-all duration-200 hover:shadow-md hover:border-slate-300 relative group flex flex-col justify-between ${className}`}
        >
          {/* Top Row: Name, Status, Target Domain, Dropdown */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-semibold text-slate-900 truncate tracking-tight">
                    {name}
                  </h3>
                  {renderStatusBadge()}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                    <Globe className="w-3 h-3 text-slate-400" />
                    {domain || 'gateways.global'}
                  </span>
                  <span>•</span>
                  <span className="text-[11px] text-slate-400">{formattedDate}</span>
                </div>
              </div>

              {/* Quick Dropdown Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      aria-label="Campaign options"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  }
                />
                <DropdownMenuContent align="end" className="w-48 bg-white shadow-lg rounded-xl p-1 border border-slate-200">
                  <DropdownMenuItem
                    onClick={() => setIsDetailsOpen(true)}
                    className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-slate-50"
                  >
                    <Info className="w-3.5 h-3.5 text-slate-500" />
                    <span>View Blast Details</span>
                  </DropdownMenuItem>

                  {status === 'running' && (
                    <DropdownMenuItem
                      onClick={() => pauseCampaign(id)}
                      className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md text-amber-600 hover:bg-amber-50"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Campaign</span>
                    </DropdownMenuItem>
                  )}

                  {status === 'paused' && (
                    <DropdownMenuItem
                      onClick={() => resumeCampaign(id)}
                      className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md text-emerald-600 hover:bg-emerald-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume Blast</span>
                    </DropdownMenuItem>
                  )}

                  {status === 'draft' && (
                    <DropdownMenuItem
                      onClick={() => fireBlast(id).catch((err) => window.alert(err instanceof Error ? err.message : String(err)))}
                      className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md text-indigo-600 hover:bg-indigo-50"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Launch Blast</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuSeparator className="my-1 border-slate-100" />

                  {(status === 'running' || status === 'paused') && (
                    <DropdownMenuItem
                      onClick={() => cancelCampaign(id)}
                      className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Cancel / Halt</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuItem
                    onClick={() => deleteCampaign(id)}
                    className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-md text-slate-500 hover:bg-slate-50"
                  >
                    <span>Remove from List</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Subject Preview */}
            <div className="bg-slate-50/80 rounded-xl p-2.5 border border-slate-100 flex items-start gap-2">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-700 font-medium line-clamp-1 italic">
                &ldquo;{subject || 'No subject line specified'}&rdquo;
              </p>
            </div>

            {/* Recipient Progress Meter */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Dispatched Progress</span>
                <span className="font-mono text-[11px] font-semibold text-slate-900">
                  {sentCount.toLocaleString()} / {totalLeads.toLocaleString()} ({progressPercent}%)
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    status === 'completed'
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                      : 'bg-gradient-to-r from-indigo-500 to-violet-600'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Metric Chips */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              <div className="bg-white/80 rounded-xl p-2 border border-slate-100 text-center shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-medium">
                  <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  <span>Delivered</span>
                </div>
                <div className="font-mono text-xs font-bold text-slate-900 mt-0.5">
                  {deliveredRate}
                </div>
              </div>

              <div className="bg-white/80 rounded-xl p-2 border border-slate-100 text-center shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-medium">
                  <Eye className="w-3 h-3 text-indigo-500" />
                  <span>Opens</span>
                </div>
                <div className="font-mono text-xs font-bold text-slate-900 mt-0.5">
                  {openRate}
                </div>
              </div>

              <div className="bg-white/80 rounded-xl p-2 border border-slate-100 text-center shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-medium">
                  <MessageSquare className="w-3 h-3 text-violet-500" />
                  <span>Replies</span>
                </div>
                <div className="font-mono text-xs font-bold text-slate-900 mt-0.5">
                  {replyRate}
                </div>
              </div>

              <div className="bg-white/80 rounded-xl p-2 border border-slate-100 text-center shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 font-medium">
                  <AlertTriangle className="w-3 h-3 text-rose-500" />
                  <span>Bounces</span>
                </div>
                <div className="font-mono text-xs font-bold text-slate-900 mt-0.5">
                  {bounceRate}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Row: Throttling Info & Primary Action Buttons */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
              <Sliders className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">{throttleSummary}</span>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              {/* Primary Action Button (Pause / Resume / Launch) */}
              {status === 'running' && (
                <button
                  type="button"
                  onClick={handleAction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold border border-amber-200/80 transition-colors cursor-pointer"
                >
                  <Pause className="w-3 h-3 fill-current" />
                  <span>Pause</span>
                </button>
              )}

              {status === 'paused' && (
                <button
                  type="button"
                  onClick={handleAction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold border border-emerald-200/80 transition-colors cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Resume</span>
                </button>
              )}

              {status === 'draft' && (
                <button
                  type="button"
                  onClick={handleAction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Zap className="w-3 h-3" />
                  <span>Launch</span>
                </button>
              )}

              {/* Cancel Button */}
              {(status === 'running' || status === 'paused') && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    confirmCancel
                      ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 animate-pulse'
                      : 'bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border-slate-200'
                  }`}
                  title={confirmCancel ? 'Click again to confirm cancel' : 'Cancel Blast'}
                >
                  <Square className="w-3 h-3" />
                  <span>{confirmCancel ? 'Confirm?' : 'Cancel'}</span>
                </button>
              )}

              {/* Details Sheet Trigger */}
              <button
                type="button"
                onClick={() => setIsDetailsOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Details</span>
                <ArrowUpRight className="w-3 h-3 text-slate-400" />
              </button>
            </div>
          </div>
        </Card>

        {/* Campaign Details Slide-over Sheet */}
        <Sheet open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
          <SheetContent open={isDetailsOpen} className="w-full sm:max-w-lg p-6 bg-white overflow-y-auto space-y-6">
            <SheetHeader className="space-y-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <SheetTitle className="text-xl font-bold text-slate-900 tracking-tight">
                  {name}
                </SheetTitle>
                {renderStatusBadge()}
              </div>
              <SheetDescription className="text-xs text-slate-500">
                Campaign ID: <span className="font-mono text-slate-700">{id}</span> • Domain:{' '}
                <span className="font-mono text-slate-700">{domain || 'gateways.global'}</span>
              </SheetDescription>
            </SheetHeader>

            {/* Key Metrics Overview */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <span className="text-[11px] text-slate-500 font-medium">Total Leads</span>
                <p className="font-mono text-lg font-bold text-slate-900 mt-1">
                  {totalLeads.toLocaleString()}
                </p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <span className="text-[11px] text-slate-500 font-medium">Delivered</span>
                <p className="font-mono text-lg font-bold text-emerald-600 mt-1">
                  {deliveredCount.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-400">({deliveredRate})</span>
                </p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <span className="text-[11px] text-slate-500 font-medium">Opened</span>
                <p className="font-mono text-lg font-bold text-indigo-600 mt-1">
                  {openedCount.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-400">({openRate})</span>
                </p>
              </div>
            </div>

            {/* Dispatch Meter */}
            <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Dispatch Progress</span>
                <span className="font-mono text-slate-900 font-bold">
                  {sentCount.toLocaleString()} / {totalLeads.toLocaleString()} ({progressPercent}%)
                </span>
              </div>
              <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 to-violet-600 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span>Created {formattedDate}</span>
                <span>{bouncedCount} bounced • {repliedCount} replies</span>
              </div>
            </div>

            {/* Subject & Body Preview */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>Message Template</span>
              </h4>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Subject Line
                  </span>
                  <p className="text-xs font-semibold text-slate-800 mt-0.5">
                    {subject || '—'}
                  </p>
                </div>
                {bodyTemplate && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                      Body Template
                    </span>
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans mt-1 bg-white p-2.5 rounded-lg border border-slate-100">
                      {bodyTemplate}
                    </pre>
                  </div>
                )}
              </div>
            </div>

            {/* Throttling and Infrastructure */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>Throttling & Fleet Routing</span>
              </h4>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400">Jitter Delays:</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {throttling?.minDelaySeconds ?? 20}s to {throttling?.maxDelaySeconds ?? 45}s
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Hourly Limit:</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {throttling?.maxPerHour ?? 180} emails/hr
                  </p>
                </div>
              </div>
            </div>

            {/* Attached Mailboxes */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-slate-400" />
                <span>Assigned Mailboxes ({assignedMailboxList.length})</span>
              </h4>
              <div className="space-y-1.5">
                {assignedMailboxList.map((mb) => (
                  <div
                    key={mb.email}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-mono text-slate-800 truncate">{mb.email}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-slate-500">
                        {mb.sentToday}/{mb.dailyLimit} today
                      </span>
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 px-1.5 py-0"
                      >
                        {mb.healthScore}%
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions Footer inside sheet */}
            <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
              {(status === 'running' || status === 'paused') ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelCampaign(id)
                    setIsDetailsOpen(false)
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
                >
                  Halt / Cancel
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                {status === 'running' && (
                  <button
                    type="button"
                    onClick={() => pauseCampaign(id)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause Blast</span>
                  </button>
                )}
                {status === 'paused' && (
                  <button
                    type="button"
                    onClick={() => resumeCampaign(id)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Resume Blast</span>
                  </button>
                )}
                {status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => {
                      fireBlast(id).catch((err) => window.alert(err instanceof Error ? err.message : String(err)))
                      setIsDetailsOpen(false)
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Launch Blast Now</span>
                  </button>
                )}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </>
    )
  }
)

CampaignCard.displayName = 'CampaignCard'
