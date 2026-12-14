'use client'

import React, { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, XCircle, RefreshCw, ShieldAlert } from 'lucide-react'

interface Proposal {
  id: string
  dot_name: string
  action_type: 'campaign_pause' | 'suppression_add' | 'recommendation'
  payload: Record<string, unknown>
  rationale: string
  status: 'pending' | 'executing' | 'executed' | 'rejected' | 'failed' | 'expired'
  decided_by: string | null
  decided_at: string | null
  result: Record<string, unknown> | null
  created_at: string
}

const STATUS_STYLES: Record<Proposal['status'], string> = {
  pending: 'bg-warning-subtle text-warning-strong border-warning/30',
  executing: 'bg-info-subtle text-info-strong border-info/30',
  executed: 'bg-success-subtle text-success-strong border-success/30',
  rejected: 'bg-slate-50 text-slate-600 border-slate-200',
  failed: 'bg-danger-subtle text-danger-strong border-danger/30',
  expired: 'bg-slate-50 text-slate-500 border-slate-200',
}

function describeAction(p: Proposal): string {
  const a = p.payload
  switch (p.action_type) {
    case 'campaign_pause':
      return `Pause campaign ${String(a.campaignId ?? '')}`
    case 'suppression_add':
      return `Suppress ${String(a.email ?? '')} (${String(a.reason ?? 'manual')})`
    case 'recommendation':
      return `Recommendation: ${String(a.title ?? '')}`
  }
}

async function fetchProposals(): Promise<{ proposals: Proposal[] } | { error: string }> {
  try {
    const res = await fetch('/api/agents/proposals', { cache: 'no-store' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { error: data.error || `HTTP ${res.status}` }
    return { proposals: data.proposals ?? [] }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

export function ProposalQueue() {
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = () => {
    setLoading(true)
    setRefreshKey((key) => key + 1)
  }

  useEffect(() => {
    let cancelled = false
    const poll = () =>
      fetchProposals().then((outcome) => {
        if (cancelled) return
        if ('proposals' in outcome) {
          setProposals(outcome.proposals)
          setError(null)
        } else {
          setError(outcome.error)
        }
        setLoading(false)
      })
    poll()
    const timer = setInterval(poll, 15_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [refreshKey])

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setBusyId(id)
    try {
      const res = await fetch(`/api/agents/proposals/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) setError(data.error || `HTTP ${res.status}`)
    } finally {
      setBusyId(null)
      refresh()
    }
  }

  const pending = proposals.filter((p) => p.status === 'pending')
  const history = proposals.filter((p) => p.status !== 'pending').slice(0, 25)

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            Approval queue
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Dots can only propose. Approving runs the action through Conduit and writes the audit log; proposals expire after 72 hours.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="text-xs text-danger-strong bg-danger-subtle border border-danger/30 rounded-xl px-3 py-2">{error}</div>
      )}

      {pending.length === 0 ? (
        <p className="text-xs text-slate-500">No proposals are waiting for approval.</p>
      ) : (
        <ul className="space-y-3">
          {pending.map((p) => (
            <li key={p.id} className="border border-amber-200 bg-amber-50/40 rounded-xl p-4 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-sm font-medium text-slate-900">{describeAction(p)}</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => decide(p.id, 'approve')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => decide(p.id, 'reject')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-white disabled:opacity-50 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-600">
                <span className="font-semibold">{p.dot_name}:</span> {p.rationale}
              </p>
              {p.action_type === 'recommendation' && (
                <p className="text-xs text-slate-600 whitespace-pre-wrap">{String(p.payload.detail ?? '')}</p>
              )}
              <p className="text-[11px] text-slate-400">Proposed {new Date(p.created_at).toLocaleString()}</p>
            </li>
          ))}
        </ul>
      )}

      {history.length > 0 && (
        <div className="pt-2">
          <h4 className="text-xs font-semibold text-slate-700 mb-2">Recent decisions</h4>
          <ul className="divide-y divide-slate-100">
            {history.map((p) => (
              <li key={p.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <span className="text-slate-700">
                  {describeAction(p)} <span className="text-slate-400">· {p.dot_name}</span>
                </span>
                <span className="flex items-center gap-2 text-slate-400">
                  {p.decided_by && <span>{p.decided_by}</span>}
                  <Badge variant="outline" className={`text-[10px] ${STATUS_STYLES[p.status]}`}>
                    {p.status}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
