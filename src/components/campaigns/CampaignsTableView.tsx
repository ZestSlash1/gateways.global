'use client'

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Check,
  Search,
  MoreVertical,
  Plus,
  Download,
  Trash2,
  Play,
  Pause,
  StopCircle,
  Edit3,
  X,
  AlertTriangle,
} from 'lucide-react'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import { useCampaignRefresh } from '@/lib/hooks/useOperationalData'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'

type TabType = 'all' | 'drafts' | 'paused' | 'sending' | 'complete'

export function CampaignsTableView() {
  const router = useRouter()
  const {
    campaigns,
    mailboxes,
    deleteCampaign,
    resumeCampaign,
    pauseCampaign,
    cancelCampaign,
    modifyCampaign,
  } = useCampaignStore()

  const { error, refresh, data } = useCampaignRefresh()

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
  }, [campaigns, activeTab, searchQuery, timeRange, sortBy])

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

  const labels = { running: 'Sending', paused: 'Paused', completed: 'Completed', draft: 'Draft' }
  const tones = { running: 'info', paused: 'warning', completed: 'success', draft: undefined }

  return (
    <div className="ops-page">
      <header className="ops-heading">
        <div>
          <h1>Campaigns</h1>
          <p>Monitor sends and review recipients, replies and mailbox limits.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="ops-button" onClick={exportCsv} disabled={!data || filteredCampaigns.length === 0}>
            <Download size={15} />Export CSV
          </button>
          <Link href="/campaigns/new" className="ops-button" data-variant="primary">
            <Plus size={16} />New campaign
          </Link>
        </div>
      </header>
      {error && <div className="ops-notice flex flex-wrap justify-between gap-2" data-tone="danger" role="alert">
        Campaign data {data ? 'may be stale' : 'unavailable'}. {error}
        <button type="button" className="underline" onClick={refresh}>Retry</button>
      </div>}
      {actionError && <p className="ops-notice" data-tone="danger" role="alert">{actionError}</p>}

      <section className="ops-panel overflow-hidden">
        <div className="ops-tabs px-2 border-b" aria-label="Filter by status">
          {([['all','All campaigns'], ['sending','Sending'], ['paused','Paused'], ['drafts','Drafts'], ['complete','Completed']] as const)
            .map(([id, label]) => (
              <button type="button" key={id} aria-pressed={activeTab === id} onClick={() => setActiveTab(id)}>
                {label}<span>{data ? counts[id] : '—'}</span>
              </button>
            ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="relative w-full sm:w-80 mr-auto">
            <Search size={15} className="text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="search" aria-label="Search campaigns" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              placeholder="Find a campaign or subject" className="ops-field w-full" style={{ paddingLeft: '2.25rem' }} />
          </div>
          <select className="ops-field" aria-label="Creation date" value={timeRange} onChange={e => setTimeRange(e.target.value)}>
            <option value="all">All dates</option>
            {[7, 30, 90].map(days => <option key={days} value={days}>Last {days} days</option>)}
          </select>
          <select className="ops-field" aria-label="Sort campaigns" value={sortBy}
            onChange={e => setSortBy(e.target.value as typeof sortBy)}>
            <option value="date">Newest first</option>
            <option value="name">Name A–Z</option>
            <option value="audience">Largest audience</option>
          </select>
        </div>
        {!data ? (!error && <p role="status" className="ops-body text-sm">Loading campaigns…</p>) : filteredCampaigns.length === 0 ? (
          <div className="ops-body border-t text-sm space-y-3">
            {campaigns.length === 0 ? (
              <><h2 className="font-semibold">No campaigns yet</h2>
              <Link className="ops-link" href="/validator">Verify your first audience</Link></>
            ) : (
              <><p>No campaigns match your filters.</p>
              <button className="ops-link" type="button" onClick={() => { setSearchQuery(''); setActiveTab('all'); setTimeRange('all') }}>Clear filters</button></>
            )}
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="ops-table min-w-[760px]">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Sending from</th>
                <th>Status</th>
                <th className="text-right">Leads</th>
                <th className="text-right" title="Unique opens divided by sends when tracked">Open rate</th>
                <th className="text-right" title="Unique clickers divided by accepted sends">Click rate</th>
                <th>Progress</th>
                <th className="w-10"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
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
                  <React.Fragment key={camp.id}>
                  <tr
                    onClick={() => router.push(`/campaigns/${camp.id}`)}
                    className="hover:bg-[#F8FAFC] transition-colors cursor-pointer group"
                  >
                    <td className="min-w-44 max-w-64">
                      <Link href={'/campaigns/' + camp.id} className="ops-link break-words">{camp.name}</Link>
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        {new Date(camp.createdAt).toISOString().slice(0, 10)}
                      </span>
                    </td>

                    {/* Domains of the campaign's mailbox pool */}
                    <td className="py-3.5 px-3 text-xs text-slate-600">
                      {domains.length > 0 ? domains.join(', ') : <span className="text-slate-400">not set</span>}
                    </td>

                    {/* Status Pill */}
                    <td className="py-3.5 px-3">
                      <span className="ops-status" data-tone={tones[camp.status]}>{labels[camp.status]}</span>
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

                    <td className="min-w-36">
                      <div className="text-xs text-muted-foreground mb-1.5">{camp.sentCount.toLocaleString()} sent · {progressPct}%</div>
                      <div className="ops-progress"><span style={{ width: progressPct + '%' }} /></div>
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
                        aria-label={'Actions for ' + camp.name} aria-expanded={activeMenuCampaignId === camp.id}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                    </td>
                  </tr>
                  {activeMenuCampaignId === camp.id && (
                    <tr className="campaign-row-menu bg-muted">
                      <td colSpan={8}>
                        <div className="flex flex-wrap justify-end gap-2">
                          {/* Start / Resume */}
                          {camp.status === 'paused' ? (
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => resumeCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                              <span>Resume sending</span>
                            </button>
                          ) : camp.status === 'running' && (
                            /* Pause */
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => pauseCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 rounded-xl transition-colors cursor-pointer"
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
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Edit</span>
                          </button>

                          {/* Cancel */}
                          {camp.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                runAction(() => cancelCampaign(camp.id))
                                setActiveMenuCampaignId(null)
                              }}
                              className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 rounded-xl transition-colors cursor-pointer"
                            >
                              <StopCircle className="w-3.5 h-3.5 text-orange-600" />
                              <span>Cancel Campaign</span>
                            </button>
                          )}


                          {/* Delete */}
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmCampaignId(camp.id)
                              setActiveMenuCampaignId(null)
                            }}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-danger-strong hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>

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
