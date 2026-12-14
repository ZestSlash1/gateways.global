'use client'

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Search,
  Filter,
  ArrowUpDown,
  MoreVertical,
  Plus,
  Download,
  CheckCircle2,
  Clock,
  Send,
  FileText,
  Copy,
  Trash2,
  Edit,
  Sparkles,
  Play,
  Pause,
  StopCircle,
  Edit3,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'

type TabType = 'all' | 'drafts' | 'paused' | 'sending' | 'complete'

export function CampaignsTableView() {
  const router = useRouter()
  const {
    campaigns,
    mailboxes,
    deleteCampaign,
    toggleCampaignStatus,
    resumeCampaign,
    pauseCampaign,
    cancelCampaign,
    modifyCampaign,
    loadRealData,
  } = useCampaignStore()

  // Keep status/progress moving without a reload (it used to load once).
  React.useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadRealData()
    }, 15000)
    return () => clearInterval(interval)
  }, [loadRealData])

  // Server errors from start/pause/cancel/delete/modify (they used to be swallowed).
  const [actionError, setActionError] = useState<string | null>(null)
  const runAction = async (action: () => Promise<void>) => {
    setActionError(null)
    try {
      await action()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    }
  }

  const [activeTab, setActiveTab] = useState<TabType>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [timeRange, setTimeRange] = useState('all')
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'audience'>('date')

  // Three dots action menu and modal state
  const [activeMenuCampaignId, setActiveMenuCampaignId] = useState<string | null>(null)
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null)
  const [isAddMailboxOpen, setIsAddMailboxOpen] = useState(false)
  const [editFormData, setEditFormData] = useState<{
    name: string
    subject: string
    minDelaySeconds: number
    maxDelaySeconds: number
    maxPerHour: number
    selectedMailboxes: string[]
  }>({
    name: '',
    subject: '',
    minDelaySeconds: 20,
    maxDelaySeconds: 45,
    maxPerHour: 180,
    selectedMailboxes: [],
  })
  const [deleteConfirmCampaignId, setDeleteConfirmCampaignId] = useState<string | null>(null)

  // Close row menu on click outside
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.campaign-row-menu')) {
        setActiveMenuCampaignId(null)
      }
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  // Tab counts
  const counts = useMemo(() => {
    return {
      all: campaigns.length,
      drafts: campaigns.filter((c) => c.status === 'draft').length,
      paused: campaigns.filter((c) => c.status === 'paused').length,
      sending: campaigns.filter((c) => c.status === 'running').length,
      complete: campaigns.filter((c) => c.status === 'completed').length,
    }
  }, [campaigns])

  // Filter & Search Logic
  const filteredCampaigns = useMemo(() => {
    const since = timeRange === 'all' ? 0 : Date.now() - Number(timeRange) * 24 * 3600 * 1000
    const list = campaigns.filter((c) => {
      if (since && new Date(c.createdAt).getTime() < since) return false
      // Tab matching
      if (activeTab === 'drafts' && c.status !== 'draft') return false
      if (activeTab === 'paused' && c.status !== 'paused') return false
      if (activeTab === 'sending' && c.status !== 'running') return false
      if (activeTab === 'complete' && c.status !== 'completed') return false

      // Status dropdown
      if (statusFilter !== 'all' && c.status !== statusFilter) return false

      // Search matching
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const nameMatch = c.name.toLowerCase().includes(q)
        const subjectMatch = c.subject.toLowerCase().includes(q)
        return nameMatch || subjectMatch
      }

      return true
    })
    return [...list].sort((a, b) =>
      sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : sortBy === 'audience'
          ? b.totalLeads - a.totalLeads
          : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
  }, [campaigns, activeTab, statusFilter, searchQuery, timeRange, sortBy])

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const header = ['Name', 'Status', 'Created (UTC)', 'Leads', 'Sent', 'Delivered', 'Bounced', 'Clicked', 'Opened (if tracked)']
    const rows = filteredCampaigns.map((c) => [
      c.name,
      c.status,
      new Date(c.createdAt).toISOString().slice(0, 16).replace('T', ' '),
      c.totalLeads,
      c.sentCount,
      c.deliveredCount,
      c.bouncedCount,
      c.clickedCount ?? 0,
      c.throttling?.trackOpens ? c.openedCount : '',
    ])
    const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'campaigns.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const sendingDomainsOf = (c: Campaign) =>
    Array.from(new Set((c.throttling?.selectedMailboxes || []).map((m) => m.split('@')[1]).filter(Boolean))).sort()

  const getStatusPill = (status: Campaign['status']) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success-subtle text-success-strong border border-success/25">
            <CheckCircle2 className="w-3 h-3" />
            Completed
          </span>
        )
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-subtle text-warning-strong border border-warning/25">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F79009] animate-pulse" />
            Sending
          </span>
        )
      case 'paused':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EBF3FE] text-[#3382F9] border border-[#3382F9]/25">
            <Clock className="w-3 h-3" />
            Paused
          </span>
        )
      case 'draft':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            <FileText className="w-3 h-3" />
            Draft
          </span>
        )
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Campaigns
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Every campaign in the workspace. Sends are limited by each mailbox's daily warmup cap.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredCampaigns.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 shadow-xs transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <Link
            href="/campaigns/new"
            className="dispatch-pill-dark px-5 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Campaign</span>
          </Link>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">{actionError}</div>
      )}

      {/* Tabs & Filters Card */}
      <div className="dispatch-card p-4 space-y-4">
        {/* Status Pill Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'drafts', label: 'Drafts', count: counts.drafts },
              { id: 'paused', label: 'Paused', count: counts.paused },
              { id: 'sending', label: 'Sending', count: counts.sending },
              { id: 'complete', label: 'Complete', count: counts.complete },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0A041A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {/* Search Input */}
          <div className="relative w-full md:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campaigns..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200/70 focus:border-[#3382F9] rounded-full text-xs text-slate-800 placeholder-slate-400 focus:outline-none transition-colors"
            />
          </div>

          {/* Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium focus:outline-none focus:border-[#3382F9]"
            >
              <option value="all">All statuses</option>
              <option value="running">Sending</option>
              <option value="paused">Paused</option>
              <option value="draft">Draft</option>
              <option value="completed">Completed</option>
            </select>

            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium focus:outline-none focus:border-[#3382F9]"
            >
              <option value="all">Created: any time</option>
              <option value="7">Created: last 7 days</option>
              <option value="30">Created: last 30 days</option>
              <option value="90">Created: last 90 days</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'date' | 'name' | 'audience')}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium focus:outline-none focus:border-[#3382F9]"
            >
              <option value="date">Sort by: Date Created</option>
              <option value="name">Sort by: Name</option>
              <option value="audience">Sort by: Leads</option>
            </select>
          </div>
        </div>
      </div>

      {/* Campaigns Data Table */}
      <div className="dispatch-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold text-[11px] select-none">
                <th className="py-3 px-4 font-semibold">Campaign</th>
                <th className="py-3 px-3 font-semibold">Sending from</th>
                <th className="py-3 px-3 font-semibold">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Leads</th>
                <th className="py-3 px-3 font-semibold text-right" title="Unique opens ÷ sent; only when open tracking is on">Open</th>
                <th className="py-3 px-3 font-semibold text-right" title="Unique clickers ÷ delivered">Click</th>
                <th className="py-3 px-4 font-semibold">Progress</th>
                <th className="py-3 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCampaigns.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                    {campaigns.length === 0 ? 'No campaigns yet.' : 'No campaigns match these filters.'}
                  </td>
                </tr>
              )}
              {filteredCampaigns.map((camp) => {
                const domains = sendingDomainsOf(camp)
                const progressPct =
                  camp.totalLeads > 0 ? Math.min(100, Math.round((camp.sentCount / camp.totalLeads) * 100)) : 0
                const openPct = !camp.throttling?.trackOpens
                  ? 'Off'
                  : camp.sentCount > 0
                    ? `${((camp.openedCount / camp.sentCount) * 100).toFixed(1)}%`
                    : '—'
                const clickPct =
                  camp.deliveredCount > 0 ? `${(((camp.clickedCount ?? 0) / camp.deliveredCount) * 100).toFixed(1)}%` : '—'

                return (
                  <tr
                    key={camp.id}
                    onClick={() => router.push(`/campaigns/${camp.id}`)}
                    className="hover:bg-[#F8FAFC] transition-colors cursor-pointer group"
                  >
                    {/* Campaign Name & Toggle */}
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            runAction(() => toggleCampaignStatus(camp.id))
                          }}
                          className={`w-7 h-4 rounded-full p-0.5 transition-colors ${
                            camp.status === 'running'
                              ? 'bg-[#3382F9]'
                              : 'bg-slate-200'
                          }`}
                          title="Toggle dispatch state"
                        >
                          <div
                            className={`w-3 h-3 rounded-full bg-white transition-transform ${
                              camp.status === 'running' ? 'translate-x-3' : ''
                            }`}
                          />
                        </button>
                        <div>
                          <span className="font-bold text-slate-900 group-hover:text-[#3382F9] transition-colors">
                            {camp.name}
                          </span>
                          <span className="block text-[10px] text-slate-400 font-normal">
                            Created {new Date(camp.createdAt).toISOString().slice(0, 10)}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Domains of the campaign's mailbox pool */}
                    <td className="py-3.5 px-3 text-[11px] text-slate-600">
                      {domains.length > 0 ? domains.join(', ') : <span className="text-slate-400">not set</span>}
                    </td>

                    {/* Status Pill */}
                    <td className="py-3.5 px-3">
                      {getStatusPill(camp.status)}
                    </td>

                    {/* Audience */}
                    <td className="py-3.5 px-3 text-right font-bold text-slate-800">
                      {camp.totalLeads.toLocaleString()}
                    </td>

                    {/* Open Rate */}
                    <td className="py-3.5 px-3 text-right font-bold text-slate-800">
                      {openPct}
                    </td>

                    {/* Click Rate */}
                    <td className="py-3.5 px-3 text-right font-bold text-slate-800">
                      {clickPct}
                    </td>

                    {/* Progress Bar */}
                    <td className="py-3.5 px-4 w-32">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#3382F9] rounded-full transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-slate-500 w-7 text-right">
                          {progressPct}%
                        </span>
                      </div>
                    </td>

                    {/* Row Action Menu */}
                    <td
                      className="py-3.5 px-3 text-right relative campaign-row-menu"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setActiveMenuCampaignId(
                            activeMenuCampaignId === camp.id ? null : camp.id
                          )
                        }
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          activeMenuCampaignId === camp.id
                            ? 'bg-slate-200 text-slate-900 shadow-xs'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                        title="Campaign Actions"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {/* Dropdown Menu Popover */}
                      {activeMenuCampaignId === camp.id && (
                        <div className="absolute right-3 top-10 z-50 w-48 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 px-1 animate-in fade-in zoom-in-95 duration-150 text-left">
                          {/* Start / Resume */}
                          {camp.status !== 'running' ? (
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => resumeCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                              <span>{camp.status === 'paused' ? 'Resume Sending' : 'Start Sending'}</span>
                            </button>
                          ) : (
                            /* Pause */
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => pauseCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 rounded-xl transition-colors cursor-pointer"
                            >
                              <Pause className="w-3.5 h-3.5 fill-amber-600 text-amber-600" />
                              <span>Pause Sending</span>
                            </button>
                          )}

                          {/* Modify */}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCampaign(camp)
                              setEditFormData({
                                name: camp.name,
                                subject: camp.subject,
                                minDelaySeconds: camp.throttling?.minDelaySeconds ?? 20,
                                maxDelaySeconds: camp.throttling?.maxDelaySeconds ?? 45,
                                maxPerHour: camp.throttling?.maxPerHour ?? 180,
                                selectedMailboxes: camp.throttling?.selectedMailboxes ?? [],
                              })
                              setActiveMenuCampaignId(null)
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Modify / Edit</span>
                          </button>

                          {/* Cancel */}
                          {camp.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => cancelCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 rounded-xl transition-colors cursor-pointer"
                            >
                              <StopCircle className="w-3.5 h-3.5 text-orange-600" />
                              <span>Cancel Campaign</span>
                            </button>
                          )}

                          <div className="h-px bg-slate-100 my-1" />

                          {/* Delete */}
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmCampaignId(camp.id)
                              setActiveMenuCampaignId(null)
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-danger-strong hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modify Campaign Modal */}
      {editingCampaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Modify Campaign</h3>
                  <p className="text-xs text-slate-400">Name, subject, sending mailboxes, and send pacing.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCampaign(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (editFormData.selectedMailboxes.length === 0) {
                  setActionError('At least one sending mailbox must be selected.')
                  return
                }
                const id = editingCampaign.id
                runAction(() => modifyCampaign(id, {
                  name: editFormData.name,
                  subject: editFormData.subject,
                  throttling: {
                    ...editingCampaign.throttling,
                    minDelaySeconds: editFormData.minDelaySeconds,
                    maxDelaySeconds: editFormData.maxDelaySeconds,
                    maxPerHour: editFormData.maxPerHour,
                    selectedMailboxes: editFormData.selectedMailboxes,
                  },
                }))
                setEditingCampaign(null)
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Campaign Name</label>
                <input
                  type="text"
                  value={editFormData.name}
                  onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:border-[#3382F9] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Line</label>
                <input
                  type="text"
                  value={editFormData.subject}
                  onChange={(e) => setEditFormData({ ...editFormData, subject: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:border-[#3382F9] focus:outline-none"
                  required
                />
              </div>

              {/* Sending Mailbox Pool */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    Sending Mailboxes ({editFormData.selectedMailboxes.length} selected)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const activeEmails = mailboxes
                          .filter((m) => m.status !== 'paused')
                          .map((m) => m.email)
                        setEditFormData((prev) => ({ ...prev, selectedMailboxes: activeEmails }))
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                    >
                      Select All Active
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setEditFormData((prev) => ({ ...prev, selectedMailboxes: [] }))}
                      className="text-[11px] font-medium text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setIsAddMailboxOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Mailbox</span>
                    </button>
                  </div>
                </div>

                {/* Capacity Summary */}
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px]">
                  <span className="text-slate-500">Combined warmup capacity:</span>
                  <span className="font-bold text-success-strong">
                    {editFormData.selectedMailboxes.reduce((sum, email) => {
                      const mb = mailboxes.find((m) => m.email.toLowerCase() === email.toLowerCase())
                      return sum + (mb?.dailyLimit || 0)
                    }, 0)}{' '}
                    emails/day today
                  </span>
                </div>

                {/* Mailbox List */}
                <div className="space-y-1.5 max-h-44 overflow-y-auto p-2 bg-slate-50/60 border border-slate-200 rounded-xl">
                  {mailboxes.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">
                      No mailboxes found in workspace.
                    </div>
                  ) : (
                    mailboxes.map((mb) => {
                      const isSelected = editFormData.selectedMailboxes.some(
                        (e) => e.toLowerCase() === mb.email.toLowerCase()
                      )
                      const isPaused = mb.status === 'paused'

                      return (
                        <div
                          key={mb.id || mb.email}
                          onClick={() => {
                            if (isPaused && !isSelected) return
                            setEditFormData((prev) => {
                              const exists = prev.selectedMailboxes.some(
                                (e) => e.toLowerCase() === mb.email.toLowerCase()
                              )
                              const updated = exists
                                ? prev.selectedMailboxes.filter(
                                    (e) => e.toLowerCase() !== mb.email.toLowerCase()
                                  )
                                : [...prev.selectedMailboxes, mb.email]
                              return { ...prev, selectedMailboxes: updated }
                            })
                          }}
                          className={`flex items-center justify-between p-2.5 rounded-xl border transition-all text-xs select-none ${
                            isPaused && !isSelected
                              ? 'bg-slate-100/50 border-slate-200/50 opacity-50 cursor-not-allowed'
                              : isSelected
                                ? 'bg-blue-50/80 border-blue-300 shadow-2xs cursor-pointer'
                                : 'bg-white border-slate-200 hover:border-slate-300 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${
                                isSelected ? 'bg-blue-600 text-white' : 'border border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 font-mono text-[11px]">{mb.email}</div>
                              <div className="text-[10px] text-slate-400">
                                {mb.provider} · {mb.warmupStage}
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            {isPaused ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                                Paused
                              </span>
                            ) : (
                              <div className="text-right">
                                <span className="font-bold text-success-strong">{mb.dailyLimit}/day</span>
                                <div className="text-[10px] text-slate-400">warmup cap</div>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                {editFormData.selectedMailboxes.length === 0 && (
                  <p className="text-[11px] text-danger-strong font-medium">
                    ⚠️ At least one sending mailbox must be selected for this campaign.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max per hour, per mailbox (spacing only; the daily warmup cap still applies)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="360"
                    value={editFormData.maxPerHour}
                    onChange={(e) => setEditFormData({ ...editFormData, maxPerHour: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Min Delay (Seconds)</label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    value={editFormData.minDelaySeconds}
                    onChange={(e) => setEditFormData({ ...editFormData, minDelaySeconds: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:border-[#3382F9] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max Delay (Seconds)</label>
                  <input
                    type="number"
                    min="1"
                    max="600"
                    value={editFormData.maxDelaySeconds}
                    onChange={(e) => setEditFormData({ ...editFormData, maxDelaySeconds: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editFormData.selectedMailboxes.length === 0}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-sm transition-colors cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmCampaignId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Delete Campaign?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Deletes the campaign and all its queue rows, including the record of who was already sent to. Daily send totals on the dashboard are kept.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmCampaignId(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Keep Campaign
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = deleteConfirmCampaignId
                  setDeleteConfirmCampaignId(null)
                  runAction(() => deleteCampaign(id))
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-colors"
              >
                Delete Forever
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Mailbox Modal */}
      <ConnectMailboxModal
        open={isAddMailboxOpen}
        onOpenChange={setIsAddMailboxOpen}
        onMailboxCreated={(newEmail) => {
          if (newEmail) {
            setEditFormData((prev) => ({
              ...prev,
              selectedMailboxes: Array.from(new Set([...prev.selectedMailboxes, newEmail])),
            }))
          }
        }}
      />
    </div>
  )
}
