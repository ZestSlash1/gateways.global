'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { fetchAuditLog, type AuditLogEntry } from '@/lib/supabase'
import {
  filterAuditByTab,
  searchAuditLog,
  exportAuditLogToCsv,
  type AuditTabFilter,
} from '@/lib/audit-utils'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ShieldCheck,
  Search,
  Download,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Flame,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Layers,
  FileSpreadsheet,
  Info,
  SlidersHorizontal,
} from 'lucide-react'

const PAGE_SIZE = 200

export default function AuditLogPage() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Newest `limit` entries are loaded; every count on the page covers only those.
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [activeTab, setActiveTab] = useState<AuditTabFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})

  const loadAuditData = async (n = limit) => {
    setIsLoading(true)
    try {
      const data = await fetchAuditLog({ limit: n })
      setEntries(data)
      setLoadError(null)
    } catch (err) {
      // Shown in place of the table: a failed read used to look like "No audit records found".
      console.error('Failed to load audit records:', err)
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadAuditData(limit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit])

  // A full page back means there may be older entries.
  const mayHaveMore = entries.length >= limit

  // Toggle detail view row
  const toggleRow = (id: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  // Filter and search
  const filteredByTab = useMemo(() => {
    return filterAuditByTab(entries, activeTab)
  }, [entries, activeTab])

  const displayedEntries = useMemo(() => {
    return searchAuditLog(filteredByTab, searchQuery)
  }, [filteredByTab, searchQuery])

  // Category counts
  const tabCounts = useMemo(() => {
    return {
      all: entries.length,
      warmup: filterAuditByTab(entries, 'warmup').length,
      mailboxes: filterAuditByTab(entries, 'mailboxes').length,
      reputation: filterAuditByTab(entries, 'reputation').length,
      campaigns: filterAuditByTab(entries, 'campaigns').length,
    }
  }, [entries])

  // Export CSV handler
  const handleExportCsv = () => {
    if (displayedEntries.length === 0) return
    const csvContent = exportAuditLogToCsv(displayedEntries)
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute(
      'download',
      `conduit-compliance-audit-${new Date().toISOString().slice(0, 10)}.csv`
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Action badge styling helper
  const renderActionBadge = (action: string) => {
    const act = (action || '').toLowerCase()

    if (act.includes('reject') || act.includes('block')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span>{action}</span>
        </span>
      )
    }

    if (act.includes('override')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>{action}</span>
        </span>
      )
    }

    if (act.includes('start') || act.includes('resume') || act.includes('created')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{action}</span>
        </span>
      )
    }

    if (act.includes('pause') || act.includes('cancel')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>{action}</span>
        </span>
      )
    }

    if (act.includes('suppression')) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          <ShieldCheck className="w-3.5 h-3.5 text-purple-600 shrink-0" />
          <span>{action}</span>
        </span>
      )
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
        <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
        <span>{action}</span>
      </span>
    )
  }

  // Format timestamp helper
  const formatTimestamp = (dateStr?: string): { date: string; time: string } => {
    if (!dateStr) return { date: '—', time: '' }
    try {
      const date = new Date(dateStr)
      return {
        date: date.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        time: date.toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      }
    } catch {
      return { date: dateStr, time: '' }
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Audit Trail
            </h1>
          </div>
          {/* Not "immutable": the table is writable, and deleting a campaign leaves no entry. */}
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            What the app records: nightly warmup changes, mailbox and domain changes, blocklist
            alerts, and lead checks. It is not a complete or tamper-proof history.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadAuditData()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={displayedEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Overview Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <Card className="card-opaque p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Entries Loaded
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono">
            {loadError ? '—' : tabCounts.all}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {mayHaveMore ? `Newest ${limit}; older entries not counted` : 'All entries'}
          </div>
        </Card>

        <Card className="card-opaque p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
            Warmup
          </div>
          <div className="text-2xl font-bold text-emerald-800 mt-1 font-mono">
            {loadError ? '—' : tabCounts.warmup}
          </div>
          <div className="text-[10px] text-emerald-600/80 mt-0.5">Nightly cap changes & holds</div>
        </Card>

        <Card className="card-opaque p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">
            Mailboxes & Domains
          </div>
          <div className="text-2xl font-bold text-amber-800 mt-1 font-mono">
            {loadError ? '—' : tabCounts.mailboxes}
          </div>
          <div className="text-[10px] text-amber-600/80 mt-0.5">Created, paused, caps, domains</div>
        </Card>

        <Card className="card-opaque p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider">
            Blocklist Alerts
          </div>
          <div className="text-2xl font-bold text-rose-800 mt-1 font-mono">
            {loadError ? '—' : tabCounts.reputation}
          </div>
          <div className="text-[10px] text-rose-600/80 mt-0.5">Listings or failed lookups</div>
        </Card>
      </div>

      {/* Filter Tabs & Search Controls */}
      <Card className="card-opaque p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/90 rounded-xl w-fit">
            {(
              [
                { id: 'all', label: 'All', count: tabCounts.all },
                { id: 'warmup', label: 'Warmup', count: tabCounts.warmup },
                { id: 'mailboxes', label: 'Mailboxes & domains', count: tabCounts.mailboxes },
                { id: 'reputation', label: 'Blocklists', count: tabCounts.reputation },
                { id: 'campaigns', label: 'Campaigns & leads', count: tabCounts.campaigns },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      active ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search actor, campaign, details..."
              className="pl-8.5 pr-3 text-xs bg-slate-50/90 border-slate-200 h-8.5 rounded-xl w-full"
            />
          </div>
        </div>

        {/* Results summary & Active search indicator */}
        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
          <span>
            Showing <span className="font-semibold text-slate-700">{displayedEntries.length}</span>{' '}
            of the {mayHaveMore ? `newest ${entries.length}` : entries.length} entries
            {mayHaveMore && (
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE_SIZE)}
                disabled={isLoading}
                className="ml-2 text-indigo-600 hover:text-indigo-800 font-medium hover:underline cursor-pointer disabled:opacity-50"
              >
                Load older
              </button>
            )}
          </span>
          {(searchQuery || activeTab !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('all')
                setSearchQuery('')
              }}
              className="text-indigo-600 hover:text-indigo-800 font-medium hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset filters</span>
            </button>
          )}
        </div>
      </Card>

      {/* Main Audit Table */}
      <Card className="card-opaque rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow className="border-b border-slate-200/80">
                <TableHead className="w-10 text-center"></TableHead>
                <TableHead className="text-xs font-semibold text-slate-600">Timestamp</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600">Actor</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600">Action</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600">Campaign ID</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600">Context Summary</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 text-xs">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RotateCcw className="w-5 h-5 text-indigo-600 animate-spin" />
                      <span>Loading audit records...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : loadError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <AlertTriangle className="w-6 h-6 text-rose-500" />
                      <span className="font-semibold text-rose-700">Could not load the audit log</span>
                      <span className="text-[11px] text-slate-500 font-mono">{loadError}</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : displayedEntries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 text-xs">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <ShieldCheck className="w-8 h-8 text-slate-300 stroke-1" />
                      <span className="font-semibold text-slate-700">No audit records found</span>
                      <span className="text-[11px] text-slate-400">
                        {searchQuery
                          ? 'Try adjusting your search query or switching tabs.'
                          : 'Entries appear here as warmup runs, mailbox changes and blocklist alerts are recorded.'}
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                displayedEntries.map((entry, idx) => {
                  const entryKey = entry.id || `audit-${idx}`
                  const isExpanded = !!expandedRows[entryKey]
                  const dt = formatTimestamp(entry.created_at)

                  return (
                    <React.Fragment key={entryKey}>
                      <TableRow
                        onClick={() => toggleRow(entryKey)}
                        className={`border-b border-slate-100 hover:bg-slate-50/80 cursor-pointer transition-colors ${
                          isExpanded ? 'bg-slate-50/60' : ''
                        }`}
                      >
                        {/* Expand caret */}
                        <TableCell className="text-center p-2">
                          <button
                            type="button"
                            aria-label={isExpanded ? 'Collapse row' : 'Expand row'}
                            className="p-1 rounded hover:bg-slate-200/60 text-slate-400 hover:text-slate-700 transition-colors"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </TableCell>

                        {/* Timestamp */}
                        <TableCell className="text-xs">
                          <div className="font-medium text-slate-800">{dt.date}</div>
                          <div className="text-[10px] font-mono text-slate-400">{dt.time}</div>
                        </TableCell>

                        {/* Actor */}
                        <TableCell className="text-xs">
                          <span className="font-mono text-[11px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/60">
                            {entry.actor || 'system'}
                          </span>
                        </TableCell>

                        {/* Action Badge */}
                        <TableCell className="text-xs whitespace-nowrap">
                          {renderActionBadge(entry.action)}
                        </TableCell>

                        {/* Campaign ID */}
                        <TableCell className="text-xs">
                          {entry.campaign_id ? (
                            <Link
                              href={`/campaigns/${entry.campaign_id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-600 hover:text-indigo-800 hover:underline"
                            >
                              <span>{entry.campaign_id}</span>
                              <ExternalLink className="w-3 h-3 opacity-70" />
                            </Link>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </TableCell>

                        {/* Context summary snippet */}
                        <TableCell className="text-xs max-w-xs truncate text-slate-600">
                          {entry.detail ? (
                            <span className="font-mono text-[11px]">
                              {entry.detail.reason
                                ? `Reason: ${entry.detail.reason}`
                                : entry.detail.requested !== undefined
                                ? `Requested: ${entry.detail.requested} | Allowed: ${entry.detail.allowed}`
                                : entry.detail.overriddenCap
                                ? `Cap override: ${entry.detail.overriddenCap}`
                                : entry.detail.email
                                ? `Email: ${entry.detail.email}`
                                : JSON.stringify(entry.detail)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </TableCell>
                      </TableRow>

                      {/* Collapsible Details Drawer */}
                      {isExpanded && (
                        <TableRow className="bg-slate-50/90 border-b border-slate-200/80">
                          <TableCell colSpan={6} className="p-4">
                            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3">
                              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                                  <span>Payload Context & Verification Details</span>
                                </span>
                                <span className="text-[10px] font-mono text-slate-400">
                                  UUID: {entry.id || 'N/A'}
                                </span>
                              </div>

                              {/* Structured quick stats if available in detail */}
                              {entry.detail && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                  {entry.detail.domain && (
                                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block uppercase">Domain</span>
                                      <span className="font-mono font-medium text-slate-800">{entry.detail.domain}</span>
                                    </div>
                                  )}
                                  {entry.detail.requested !== undefined && (
                                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block uppercase">Requested</span>
                                      <span className="font-mono font-medium text-slate-800">{entry.detail.requested}</span>
                                    </div>
                                  )}
                                  {entry.detail.allowed !== undefined && (
                                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block uppercase">Allowed</span>
                                      <span className="font-mono font-medium text-emerald-700">{entry.detail.allowed}</span>
                                    </div>
                                  )}
                                  {entry.detail.blocked !== undefined && (
                                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                                      <span className="text-[10px] text-slate-400 block uppercase">Blocked</span>
                                      <span className="font-mono font-medium text-rose-700">{entry.detail.blocked}</span>
                                    </div>
                                  )}
                                  {entry.detail.overriddenCap !== undefined && (
                                    <div className="p-2 rounded-lg bg-amber-50/50 border border-amber-200">
                                      <span className="text-[10px] text-amber-700 block uppercase">Overridden Cap</span>
                                      <span className="font-mono font-medium text-amber-900">{entry.detail.overriddenCap}</span>
                                    </div>
                                  )}
                                  {entry.detail.reason && (
                                    <div className="col-span-2 p-2 rounded-lg bg-rose-50/50 border border-rose-200">
                                      <span className="text-[10px] text-rose-700 block uppercase">Reason</span>
                                      <span className="font-medium text-rose-900">{entry.detail.reason}</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Raw JSON viewer */}
                              <div>
                                <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                                  Raw Payload JSON
                                </div>
                                <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-48 leading-relaxed">
                                  {JSON.stringify(entry.detail || {}, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}