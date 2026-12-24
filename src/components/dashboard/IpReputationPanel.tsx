'use client'

import React, { useEffect, useState, useMemo } from 'react'
import {
  ShieldCheck,
  ShieldAlert,
  Server,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Inbox,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react'
import type { IpReputationCheckResult, MailboxReputationResult } from '@/lib/server/reputation-service'

// Shapes returned by /api/reputation (see lib/server/reputation-service.ts).
type IpReputationData = IpReputationCheckResult & { id?: string }
type MailboxReputationData = MailboxReputationResult

interface ReputationApiResponse {
  ok: boolean
  role: string
  reputation: {
    ips: IpReputationData[]
    mailboxes: MailboxReputationData[]
    aggregateScore: number | null
  }
}

interface DomainSummary {
  domain: string
  domainShort: string
  mailboxesCount: number
  totalSent: number
  totalBounces: number
  bounceRate: number
  isResting: boolean
}

export function IpReputationPanel({ className = '' }: { className?: string }) {
  const [data, setData] = useState<ReputationApiResponse['reputation'] | null>(null)
  const [loading, setLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [expandedIp, setExpandedIp] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadedAt, setLoadedAt] = useState(0)
  const [selectedDomain, setSelectedDomain] = useState<string>('all')

  const loadReputation = async () => {
    try {
      const res = await fetch('/api/reputation?scope=admin')
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.reputation) {
        setData(json.reputation)
        setError(null)
        setLoadedAt(Date.now())
        if (json.reputation.ips.length > 0 && !expandedIp) {
          setExpandedIp(json.reputation.ips[0].ipId)
        }
      } else {
        setError(json.error || `Reputation couldn't be loaded (HTTP ${res.status}).`)
      }
    } catch {
      setError("Reputation couldn't be loaded (network error).")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReputation()
  }, [])

  const handleManualScan = async () => {
    setIsRefreshing(true)
    try {
      const res = await fetch('/api/cron/reputation-scan', { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || json.ok === false) {
        setError(json.error || `Blocklist scan failed (HTTP ${res.status}).`)
      }
      await loadReputation()
    } catch {
      setError('Blocklist scan failed (network error).')
    } finally {
      setIsRefreshing(false)
    }
  }

  const ips = data?.ips || []
  const mailboxes = data?.mailboxes || []
  const anyListed = ips.some((i) => i.listed)

  // Compute per-domain aggregates
  const domainSummaries = useMemo<DomainSummary[]>(() => {
    const map = new Map<string, { mailboxesCount: number; totalSent: number; totalBounces: number; allPaused: boolean }>()

    for (const mb of mailboxes) {
      const parts = String(mb.email || '').split('@')
      const domain = parts[1]?.toLowerCase() || 'other'
      const existing = map.get(domain) || { mailboxesCount: 0, totalSent: 0, totalBounces: 0, allPaused: true }
      existing.mailboxesCount += 1
      existing.totalSent += mb.totalSent || 0
      existing.totalBounces += mb.bounces || 0
      if (!mb.paused) existing.allPaused = false
      map.set(domain, existing)
    }

    const result: DomainSummary[] = []
    for (const [domain, stats] of map.entries()) {
      const isResting = domain === 'gateways.global' || stats.allPaused
      const bounceRate = stats.totalSent > 0 ? (stats.totalBounces / stats.totalSent) * 100 : 0
      const domainShort = domain.length > 15 ? domain.replace('getgatewaysglobal', 'ggg') : domain
      result.push({
        domain,
        domainShort,
        mailboxesCount: stats.mailboxesCount,
        totalSent: stats.totalSent,
        totalBounces: stats.totalBounces,
        bounceRate: Math.round(bounceRate * 10) / 10,
        isResting,
      })
    }

    // Sort: active non-resting domains first, then resting
    return result.sort((a, b) => {
      if (a.isResting !== b.isResting) return a.isResting ? 1 : -1
      return b.totalSent - a.totalSent
    })
  }, [mailboxes])

  const filteredMailboxes = useMemo(() => {
    if (selectedDomain === 'all') return mailboxes
    return mailboxes.filter((mb) => {
      const parts = String(mb.email || '').split('@')
      const domain = parts[1]?.toLowerCase() || 'other'
      return domain === selectedDomain
    })
  }, [mailboxes, selectedDomain])

  const activeDomainSummary = useMemo(() => {
    if (selectedDomain === 'all') {
      const activeDomains = domainSummaries.filter((d) => !d.isResting)
      const totalSent = activeDomains.reduce((acc, d) => acc + d.totalSent, 0)
      const totalBounces = activeDomains.reduce((acc, d) => acc + d.totalBounces, 0)
      const bounceRate = totalSent > 0 ? (totalBounces / totalSent) * 100 : 0
      return {
        domain: 'Active Sending Pool',
        domainShort: 'Active',
        mailboxesCount: activeDomains.reduce((acc, d) => acc + d.mailboxesCount, 0),
        totalSent,
        totalBounces,
        bounceRate: Math.round(bounceRate * 10) / 10,
        isResting: false,
      }
    }
    return domainSummaries.find((d) => d.domain === selectedDomain) || null
  }, [domainSummaries, selectedDomain])

  return (
    <div className={`dispatch-card p-5 ${className}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${
              anyListed ? 'bg-rose-600' : 'bg-[#3382F9]'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Sending IP & Fleet Reputation
            </h3>
            <p className="text-[11px] text-slate-400">
              Daily blocklist check & per-mailbox bounce telemetry
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleManualScan}
          disabled={isRefreshing}
          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Run DNSBL RBL Scan"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="mb-2 p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
          {error}
        </div>
      )}

      {!loading && data && ips.length === 0 && (
        <div className="py-3 text-center text-xs text-slate-500">
          No sending IP found (sending_ips is empty and MX discovery returned nothing).
        </div>
      )}

      {loading && !data && (
        <div className="py-6 text-center text-xs text-slate-400">
          Loading sending IP reputation...
        </div>
      )}

      {/* Sending IPs List */}
      <div className="space-y-2.5">
        {ips.map((ip) => {
          const isExpanded = expandedIp === ip.ipId
          return (
            <div
              key={ip.ipId}
              className="rounded-xl border border-slate-200/80 bg-slate-50/60 overflow-hidden text-xs transition-all"
            >
              <button
                type="button"
                onClick={() => setExpandedIp(isExpanded ? null : ip.ipId)}
                className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-100/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {ip.listed ? (
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-slate-900 block truncate">
                      {ip.ipAddress}
                    </span>
                    <span className="text-[10px] text-slate-500 block truncate">
                      {ip.label || 'Sending Node'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase ${
                      ip.listed
                        ? 'bg-rose-100 text-rose-800'
                        : ip.incomplete
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                    title={ip.incomplete ? 'Some blocklist lookups failed, so this is not a full all-clear' : undefined}
                  >
                    {ip.listed ? 'LISTED' : ip.incomplete ? 'PARTLY CHECKED' : 'NOT LISTED'}
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
              </button>

              {/* Expanded RBL Providers Detail: Single-column for full legibility */}
              {isExpanded && (
                <div className="p-3 border-t border-slate-200/70 bg-white/70 space-y-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    DNSBL Provider Checks
                  </span>
                  <div className="space-y-1.5">
                    {ip.listings.map((list) => (
                      <div
                        key={list.list}
                        className="p-1.5 px-2.5 rounded-lg border border-slate-200/60 bg-slate-50/80 flex items-center justify-between text-[11px]"
                      >
                        <span className="font-medium text-slate-700 truncate mr-2" title={list.list}>
                          {list.list}
                        </span>
                        <span
                          className={`font-mono font-bold text-[9px] shrink-0 px-1.5 py-0.5 rounded uppercase ${
                            list.status === 'listed'
                              ? 'bg-rose-100 text-rose-700'
                              : list.status === 'error'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                          title={list.details}
                        >
                          {list.status === 'listed' ? 'LISTED' : list.status === 'error' ? 'LOOKUP FAILED' : 'NOT LISTED'}
                        </span>
                      </div>
                    ))}
                  </div>
                  {ip.checkedAt && (
                    <span className="text-[9px] text-slate-400 font-mono block pt-1">
                      Checked {new Date(ip.checkedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC
                      {loadedAt - new Date(ip.checkedAt).getTime() > 36 * 3600 * 1000 && ' (over a day old)'}
                    </span>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Fleet Mailboxes Section */}
      {mailboxes.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Mailbox Fleet ({filteredMailboxes.length} of {mailboxes.length})
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              24h Sent / Bounce
            </span>
          </div>

          {/* Domain Segment Filters */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedDomain('all')}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors ${
                selectedDomain === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({mailboxes.length})
            </button>
            {domainSummaries.map((ds) => (
              <button
                key={ds.domain}
                type="button"
                onClick={() => setSelectedDomain(ds.domain)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  selectedDomain === ds.domain
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{ds.domainShort}</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    ds.isResting
                      ? 'bg-slate-400'
                      : ds.bounceRate > 2.0
                      ? 'bg-rose-500'
                      : 'bg-emerald-500'
                  }`}
                />
              </button>
            ))}
          </div>

          {/* Domain Summary Alert Pill */}
          {activeDomainSummary && (
            <div
              className={`p-2 rounded-lg text-[11px] border ${
                activeDomainSummary.isResting
                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                  : activeDomainSummary.bounceRate > 2.0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center justify-between font-medium">
                <span className="font-mono truncate">{activeDomainSummary.domain}</span>
                <span className="font-bold shrink-0 font-mono text-[10px]">
                  {activeDomainSummary.isResting
                    ? 'Resting (Paused)'
                    : `${activeDomainSummary.totalSent} sent · ${activeDomainSummary.bounceRate.toFixed(1)}% bounce`}
                </span>
              </div>
              {activeDomainSummary.bounceRate > 2.0 && !activeDomainSummary.isResting && (
                <p className="text-[10px] text-amber-700 mt-1 leading-tight">
                  Notice: {activeDomainSummary.totalBounces} bounces across {activeDomainSummary.totalSent} warmup sends.
                  Run Reacher verification on cold lead lists before launching new campaigns.
                </p>
              )}
            </div>
          )}

          {/* Mailbox Cards with 2-Line Row Layout */}
          <div className="max-h-[380px] overflow-y-auto space-y-1.5 pr-0.5">
            {filteredMailboxes.map((mb) => {
              const isResting = mb.email.endsWith('@gateways.global') || mb.paused
              return (
                <div
                  key={mb.mailboxId}
                  className="p-2 rounded-lg bg-slate-50/80 border border-slate-200/60 hover:bg-slate-100/70 transition-colors"
                >
                  {/* Row 1: Email Address and Status Badge */}
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Inbox
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isResting ? 'text-slate-400' : mb.bounceRate > 2.0 ? 'text-warning-strong' : 'text-slate-500'
                        }`}
                      />
                      <span
                        className="font-medium text-slate-800 truncate text-[11px]"
                        title={mb.email}
                      >
                        {mb.email}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono font-bold text-[9px] uppercase shrink-0 ${
                        mb.paused
                          ? 'bg-slate-100 text-slate-500'
                          : mb.bounceRate > 2.0
                          ? 'bg-rose-100 text-rose-700'
                          : mb.totalSent > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {mb.paused ? 'PAUSED' : mb.status === 'No sends' ? 'IDLE' : mb.status}
                    </span>
                  </div>

                  {/* Row 2: Sent Count and Bounce Metrics */}
                  <div className="flex items-center justify-between mt-1 pt-1 border-t border-slate-200/50 text-[10px] font-mono">
                    <span className="text-slate-500">
                      {mb.totalSent > 0 ? (
                        <span>
                          <strong className="text-slate-700 font-semibold">{mb.totalSent}</strong> sent
                        </span>
                      ) : (
                        <span className="text-slate-400">0 sends</span>
                      )}
                    </span>
                    <div>
                      {mb.totalSent > 0 ? (
                        <span
                          className={
                            mb.bounceRate > 2.0
                              ? 'text-danger-strong font-bold'
                              : 'text-emerald-700 font-medium'
                          }
                          title={`${mb.bounces} bounced or rejected out of ${mb.totalSent} total sends`}
                        >
                          {mb.bounces > 0
                            ? `${mb.bounces} bounced (${mb.bounceRate.toFixed(1)}%)`
                            : '0% bounced · clean'}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
