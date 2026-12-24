'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Inbox,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Mail,
  Send,
  UserCheck,
  Ban,
  Clock,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import type { FleetReplyItem } from '@/app/api/fleet/replies/route'

export function RepliesPanel({ canEdit }: { canEdit: boolean }) {
  const [replies, setReplies] = useState<FleetReplyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'human' | 'pending' | 'unsubscribe' | 'auto'>('all')
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({})
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const fetchReplies = async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/fleet/replies', { cache: 'no-store' })
      const json = await res.json()
      if (json.ok) {
        setReplies(json.replies || [])
        setError(null)
      } else {
        setError(json.error || 'Failed to load replies')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchReplies()
  }, [])

  const handleDecision = async (proposalId: string, action: 'approve' | 'reject') => {
    if (!canEdit) return
    setActionLoading((prev) => ({ ...prev, [proposalId]: true }))

    try {
      const res = await fetch('/api/fleet/replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposalId, action }),
      })
      const json = await res.json()
      if (json.ok) {
        // Optimistically update
        setReplies((prev) =>
          prev.map((r) =>
            r.proposalId === proposalId
              ? { ...r, proposalStatus: action === 'approve' ? 'executed' : 'rejected' }
              : r
          )
        )
      } else {
        alert(json.error || 'Action failed')
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err))
    } finally {
      setActionLoading((prev) => ({ ...prev, [proposalId]: false }))
    }
  }

  const filteredReplies = useMemo(() => {
    return replies.filter((r) => {
      if (filter === 'human' && r.kind !== 'human') return false
      if (filter === 'pending' && (r.kind !== 'human' || r.proposalStatus !== 'pending')) return false
      if (filter === 'unsubscribe' && r.kind !== 'unsubscribe') return false
      if (filter === 'auto' && r.kind !== 'auto') return false

      if (!search.trim()) return true
      const q = search.toLowerCase()
      return (
        r.fromEmail.toLowerCase().includes(q) ||
        r.dotName.toLowerCase().includes(q) ||
        r.mailbox.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.snippet.toLowerCase().includes(q)
      )
    })
  }, [replies, filter, search])

  const stats = useMemo(() => {
    const total = replies.length
    const human = replies.filter((r) => r.kind === 'human').length
    const pending = replies.filter((r) => r.kind === 'human' && r.proposalStatus === 'pending').length
    const unsubs = replies.filter((r) => r.kind === 'unsubscribe').length
    return { total, human, pending, unsubs }
  }, [replies])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Inbox className="h-5 w-5 text-indigo-600" />
            Inbound Reply Triage
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor and triage prospect responses across all active Dots without logging into Mailcow Webmail.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchReplies}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition shadow-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Replies</span>
            <Inbox className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{stats.total}</div>
          <div className="text-[11px] text-slate-400 pt-1">Across all sending mailboxes</div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Human Leads</span>
            <UserCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700">{stats.human}</div>
          <div className="text-[11px] text-success-strong pt-1 flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3" /> Filtered from auto-replies
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Approvals</span>
            <Sparkles className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-700">{stats.pending}</div>
          <div className="text-[11px] text-warning-strong pt-1">Awaiting 1-tap review</div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Opt-Outs Suppressed</span>
            <Ban className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{stats.unsubs}</div>
          <div className="text-[11px] text-danger-strong pt-1">Auto-added to suppression</div>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search prospect email, Dot, subject, snippet..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'human', label: 'Human Leads' },
              { key: 'pending', label: 'Pending Drafts' },
              { key: 'unsubscribe', label: 'Unsubscribes' },
              { key: 'auto', label: 'Auto-Replies' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => setFilter(item.key)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                filter === item.key
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Replies List */}
      <div className="space-y-3">
        {error && (
          <Card className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs">
            {error}
          </Card>
        )}

        {filteredReplies.length === 0 ? (
          <Card className="p-8 text-center text-slate-400 rounded-2xl border border-slate-200">
            {loading ? 'Scanning inbound replies...' : 'No replies matching the selected filters.'}
          </Card>
        ) : (
          filteredReplies.map((reply) => {
            const isExpanded = expandedId === reply.id
            const isPending = reply.proposalStatus === 'pending'
            const isExecuted = reply.proposalStatus === 'executed'

            return (
              <Card
                key={reply.id}
                className="p-4 rounded-2xl border border-slate-200 hover:border-slate-300 transition shadow-xs space-y-3"
              >
                {/* Top Row: Lead Email, Persona, Badges, Date */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-xs text-slate-900">{reply.fromEmail}</span>
                    <span className="text-[11px] text-slate-400">→</span>
                    <span className="text-[11px] text-indigo-700 font-medium bg-indigo-50 px-2 py-0.5 rounded-md">
                      {reply.dotName} ({reply.mailbox})
                    </span>

                    {/* Intent Badge */}
                    {reply.kind === 'human' ? (
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        Human Interest
                      </Badge>
                    ) : reply.kind === 'unsubscribe' ? (
                      <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-200">
                        Unsubscribe
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-600 border-slate-200">
                        Auto-Reply
                      </Badge>
                    )}

                    {/* Proposal Status Badge */}
                    {isPending && (
                      <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">
                        Draft Pending
                      </Badge>
                    )}
                    {isExecuted && (
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        Reply Sent
                      </Badge>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(reply.receivedAt).toLocaleString()}
                  </div>
                </div>

                {/* Subject & Snippet */}
                <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-100 text-xs">
                  <div className="font-medium text-slate-800 mb-1">{reply.subject}</div>
                  <div className="text-slate-600 text-[11px] whitespace-pre-line leading-relaxed">
                    {reply.snippet || '(empty message body)'}
                  </div>
                </div>

                {/* AI Draft Response Drawer */}
                {reply.draftBody && (
                  <div className="pt-1 border-t border-slate-100">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : reply.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer transition py-1"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {isExpanded ? 'Hide AI Draft Reply' : 'View AI Suggested Reply'}
                      {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-100 space-y-3">
                        <div className="text-[11px] font-semibold text-indigo-900 flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                          Suggested Draft for {reply.dotName}:
                        </div>
                        <div className="text-xs text-slate-700 whitespace-pre-line bg-white p-3 rounded-lg border border-indigo-100 leading-relaxed font-sans">
                          {reply.draftBody}
                        </div>

                        {/* Actions */}
                        {isPending && canEdit && reply.proposalId && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              onClick={() => handleDecision(reply.proposalId!, 'approve')}
                              disabled={actionLoading[reply.proposalId!]}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shadow-xs transition"
                            >
                              <Send className="h-3 w-3" />
                              {actionLoading[reply.proposalId!] ? 'Sending...' : 'Approve & Send Draft'}
                            </button>
                            <button
                              onClick={() => handleDecision(reply.proposalId!, 'reject')}
                              disabled={actionLoading[reply.proposalId!]}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-600 text-xs font-medium cursor-pointer transition"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        )}

                        {isExecuted && (
                          <div className="text-[11px] text-success-strong font-medium flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Dispatched to lead.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            )
          })
        )}
      </div>
    </div>
  )
}
