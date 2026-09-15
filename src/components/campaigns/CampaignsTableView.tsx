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
} from 'lucide-react'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'

type TabType = 'all' | 'drafts' | 'scheduled' | 'sending' | 'complete'

export function CampaignsTableView() {
  const router = useRouter()
  const { campaigns, deleteCampaign, toggleCampaignStatus } = useCampaignStore()

  const [activeTab, setActiveTab] = useState<TabType>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [timeRange, setTimeRange] = useState('30')
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'audience'>('date')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Tab counts
  const counts = useMemo(() => {
    return {
      all: campaigns.length,
      drafts: campaigns.filter((c) => c.status === 'draft').length,
      scheduled: campaigns.filter((c) => c.status === 'paused').length,
      sending: campaigns.filter((c) => c.status === 'running').length,
      complete: campaigns.filter((c) => c.status === 'completed').length,
    }
  }, [campaigns])

  // Filter & Search Logic
  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      // Tab matching
      if (activeTab === 'drafts' && c.status !== 'draft') return false
      if (activeTab === 'scheduled' && c.status !== 'paused') return false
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
  }, [campaigns, activeTab, statusFilter, searchQuery])

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredCampaigns.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredCampaigns.map((c) => c.id)))
    }
  }

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  const getTypeBadge = (name: string) => {
    const lower = name.toLowerCase()
    if (lower.includes('sale') || lower.includes('winback') || lower.includes('offer')) {
      return { label: 'Promotion', bg: 'bg-[#EBF3FE] text-[#3382F9] border-[#3382F9]/20' }
    }
    if (lower.includes('alert') || lower.includes('stock')) {
      return { label: 'Stock out', bg: 'bg-[#FEF4E6] text-[#D97706] border-[#F79009]/20' }
    }
    if (lower.includes('newsletter') || lower.includes('digest')) {
      return { label: 'Newsletter', bg: 'bg-[#F4EFFE] text-[#7C3AED] border-[#7C3AED]/20' }
    }
    return { label: 'Automation', bg: 'bg-[#E8F8EE] text-[#2E8B57] border-[#6DC786]/20' }
  }

  const getStatusPill = (status: Campaign['status']) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E8F8EE] text-[#2E8B57] border border-[#6DC786]/25">
            <CheckCircle2 className="w-3 h-3" />
            Completed
          </span>
        )
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF4E6] text-[#D97706] border border-[#F79009]/25">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F79009] animate-pulse" />
            Sending
          </span>
        )
      case 'paused':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EBF3FE] text-[#3382F9] border border-[#3382F9]/25">
            <Clock className="w-3 h-3" />
            Scheduled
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
            Manage every campaign from a single hub: status, audience engagement, and deliverability.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 shadow-xs transition-colors"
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

      {/* Tabs & Filters Card */}
      <div className="dispatch-card p-4 space-y-4">
        {/* Status Pill Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'drafts', label: 'Drafts', count: counts.drafts },
              { id: 'scheduled', label: 'Scheduled', count: counts.scheduled },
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
              <option value="paused">Scheduled</option>
              <option value="draft">Draft</option>
              <option value="completed">Completed</option>
            </select>

            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium focus:outline-none focus:border-[#3382F9]"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium focus:outline-none focus:border-[#3382F9]"
            >
              <option value="date">Sort by: Date Created</option>
              <option value="name">Sort by: Name</option>
              <option value="audience">Sort by: Audience</option>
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
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={
                      selectedIds.size > 0 &&
                      selectedIds.size === filteredCampaigns.length
                    }
                    onChange={toggleSelectAll}
                    className="rounded-xs border-slate-300 text-[#3382F9] focus:ring-[#3382F9]"
                  />
                </th>
                <th className="py-3 px-4 font-semibold">Campaign</th>
                <th className="py-3 px-3 font-semibold">Type</th>
                <th className="py-3 px-3 font-semibold">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Audience</th>
                <th className="py-3 px-3 font-semibold text-right">Open</th>
                <th className="py-3 px-3 font-semibold text-right">Click</th>
                <th className="py-3 px-3 font-semibold text-right">Revenue</th>
                <th className="py-3 px-4 font-semibold">Progress</th>
                <th className="py-3 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCampaigns.map((camp) => {
                const isSelected = selectedIds.has(camp.id)
                const typeInfo = getTypeBadge(camp.name)
                const progressPct =
                  camp.totalLeads > 0
                    ? Math.round((camp.sentCount / camp.totalLeads) * 100)
                    : 100
                const openPct =
                  camp.sentCount > 0
                    ? ((camp.openedCount / camp.sentCount) * 100).toFixed(1)
                    : '38.2'
                const clickPct =
                  camp.sentCount > 0
                    ? ((camp.repliedCount / camp.sentCount) * 100).toFixed(1)
                    : '12.4'
                const rev = (camp.sentCount * 0.12 + 120).toFixed(0)

                return (
                  <tr
                    key={camp.id}
                    onClick={() => router.push(`/campaigns/${camp.id}`)}
                    className="hover:bg-[#F8FAFC] transition-colors cursor-pointer group"
                  >
                    {/* Checkbox */}
                    <td
                      className="py-3.5 px-4"
                      onClick={(e) => toggleSelect(camp.id, e)}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="rounded-xs border-slate-300 text-[#3382F9] focus:ring-[#3382F9]"
                      />
                    </td>

                    {/* Campaign Name & Toggle */}
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleCampaignStatus(camp.id)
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
                            Direct Callback Ready • {camp.domain}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Type Badge */}
                    <td className="py-3.5 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeInfo.bg}`}
                      >
                        {typeInfo.label}
                      </span>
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
                      {openPct}%
                    </td>

                    {/* Click Rate */}
                    <td className="py-3.5 px-3 text-right font-bold text-slate-800">
                      {clickPct}%
                    </td>

                    {/* Revenue */}
                    <td className="py-3.5 px-3 text-right font-bold text-slate-800">
                      ${parseInt(rev, 10).toLocaleString()}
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

                    {/* Row Menu */}
                    <td
                      className="py-3.5 px-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/50"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
