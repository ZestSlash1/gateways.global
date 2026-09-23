'use client'

import React, { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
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

export function IpReputationPanel({ className = '' }: { className?: string }) {
  const [data, setData] = useState<ReputationApiResponse['reputation'] | null>(null)
  const [loading, setLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [expandedIp, setExpandedIp] = useState<string | null>(null)
  // Load/scan failures are shown (they used to leave an empty card).
  const [error, setError] = useState<string | null>(null)
  const [loadedAt, setLoadedAt] = useState(0)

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
              Latest blocklist check per IP (daily 06:15 UTC, or refresh) · mailbox sends yesterday + today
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
        <div className="mb-2 p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">{error}</div>
      )}

      {!loading && data && ips.length === 0 && (
        <div className="py-3 text-center text-xs text-slate-500">No sending IP found (sending_ips is empty and MX discovery returned nothing).</div>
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

              {/* Expanded RBL Providers Detail */}
              {isExpanded && (
                <div className="p-3 border-t border-slate-200/70 bg-white/70 space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    DNSBL Provider Checks
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ip.listings.map((list) => (
                      <div
                        key={list.list}
                        className="p-1.5 rounded-lg border border-slate-200/50 bg-slate-50/80 flex items-center justify-between text-[11px]"
                      >
                        <span className="font-medium text-slate-700 truncate mr-1">
                          {list.list}
                        </span>
                        <span
                          className={`font-mono font-bold text-[10px] shrink-0 ${
                            list.status === 'listed'
                              ? 'text-rose-600'
                              : list.status === 'error'
                              ? 'text-amber-600'
                              : 'text-emerald-600'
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

      {/* Fleet Mailboxes Health Table */}
      {mailboxes.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Mailboxes: bounces over yesterday + today (UTC)
          </span>
          <div className="space-y-1.5">
            {mailboxes.map((mb) => (
              <div
                key={mb.mailboxId}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-50/70 border border-slate-200/50 text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Inbox className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="font-medium text-slate-800 truncate text-[11px]">
                    {mb.email}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
                  <span
                    className={
                      mb.bounceRate > 2.0 ? 'text-rose-600 font-bold' : 'text-slate-600'
                    }
                    title={`${mb.totalSent} sent, ${mb.bounces} bounced or blocked`}
                  >
                    {mb.totalSent > 0 ? `${mb.totalSent} sent · ${mb.bounceRate.toFixed(1)}% bounced` : 'no sends'}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span
                    className={`px-1.5 py-0.2 rounded font-bold text-[9px] uppercase ${
                      mb.paused ? 'bg-slate-100 text-slate-500' : 'bg-slate-200/70 text-slate-700'
                    }`}
                  >
                    {mb.paused ? 'Paused' : mb.status === 'No sends' ? '—' : mb.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
