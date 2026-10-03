'use client'

import React, { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ProposalQueue } from '@/components/agents/ProposalQueue'
import { Bot, Send, FileText, RefreshCw, AlertTriangle } from 'lucide-react'

interface Dot {
  id: string
  name: string
  instructions: string
  spaceId: string
  spaceIds: string[]
}

interface Space {
  id: string
  name: string
}

interface Workspace {
  dots: Dot[]
  spaces: Space[]
  setup: { intelligence: boolean; model: boolean; missing: string[] }
}

interface PageSummary {
  id: string
  spaceId: string
  title: string
  content?: string
  updatedAt: number
}

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { cache: 'no-store', ...init })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data as T
}

export default function AgentsPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [dotId, setDotId] = useState('')
  const [prompt, setPrompt] = useState('')
  const [threadId, setThreadId] = useState<string | undefined>()
  const [reply, setReply] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [turnError, setTurnError] = useState<string | null>(null)
  const [pages, setPages] = useState<PageSummary[]>([])
  const [openPage, setOpenPage] = useState<PageSummary | null>(null)

  const [workspaceKey, setWorkspaceKey] = useState(0)
  const [pagesKey, setPagesKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    getJson<Workspace>('/api/agents/opendots/workspace')
      .then((data) => {
        if (cancelled) return
        setWorkspace(data)
        setWorkspaceError(null)
        setDotId((current) => current || data.dots[0]?.id || '')
      })
      .catch((err) => {
        if (!cancelled) setWorkspaceError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceKey])

  const selectedDot = workspace?.dots.find((d) => d.id === dotId)
  const spaceId = selectedDot?.spaceId

  useEffect(() => {
    if (!spaceId) return
    let cancelled = false
    getJson<PageSummary[]>(`/api/agents/opendots/spaces/${encodeURIComponent(spaceId)}/pages`)
      .then((data) => {
        if (!cancelled) setPages(data)
      })
      .catch(() => {
        if (!cancelled) setPages([])
      })
    return () => {
      cancelled = true
    }
  }, [spaceId, pagesKey])

  const selectDot = (id: string) => {
    setDotId(id)
    setThreadId(undefined)
    setReply(null)
    setOpenPage(null)
    setPages([])
  }

  const send = async () => {
    if (!dotId || prompt.trim().length < 3) return
    setSending(true)
    setTurnError(null)
    try {
      const data = await getJson<{ threadId: string; text: string }>('/api/agents/opendots/conduit/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dotId, prompt: prompt.trim(), threadId }),
      })
      setThreadId(data.threadId)
      setReply(data.text)
      setPrompt('')
      setPagesKey((key) => key + 1)
    } catch (err) {
      setTurnError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  const missing = workspace?.setup.missing ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Agents</h1>
          <p className="text-xs text-slate-500 mt-1">
            OpenDots specialists working against Conduit. They read dashboard data and propose actions; operators approve every change.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {workspaceError ? (
            <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-200">OpenDots offline</Badge>
          ) : missing.length ? (
            <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">Setup required</Badge>
          ) : workspace ? (
            <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">OpenDots connected</Badge>
          ) : null}
          <button
            type="button"
            onClick={() => setWorkspaceKey((key) => key + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {(workspaceError || missing.length > 0) && (
        <Card className="card-opaque p-4 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-xs text-slate-600">
            {workspaceError
              ? `Conduit could not reach OpenDots: ${workspaceError}`
              : `OpenDots is running but needs: ${missing.join(', ')}.`}{' '}
            See <span className="font-mono">docs/opendots.md</span>.
          </div>
        </Card>
      )}

      <ProposalQueue />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="card-opaque p-6 rounded-2xl space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Bot className="w-4 h-4 text-indigo-600" /> Ask a Dot
          </h3>
          <select
            value={dotId}
            onChange={(e) => selectDot(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            aria-label="Dot"
          >
            {(workspace?.dots ?? []).map((dot) => (
              <option key={dot.id} value={dot.id}>
                {dot.name}
              </option>
            ))}
          </select>
          {selectedDot && <p className="text-[11px] text-slate-500 line-clamp-2">{selectedDot.instructions}</p>}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            maxLength={4000}
            placeholder="e.g. Review today's bounce rates and propose pausing any campaign above 2%."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {threadId ? 'Continuing this conversation' : 'Starts a new conversation'}
            </span>
            <button
              type="button"
              onClick={send}
              disabled={sending || !dotId || prompt.trim().length < 3 || missing.length > 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> {sending ? 'Working…' : 'Send'}
            </button>
          </div>
          {turnError && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{turnError}</div>
          )}
          {reply && (
            <div className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 whitespace-pre-wrap max-h-96 overflow-auto">
              {reply}
            </div>
          )}
        </Card>

        <Card className="card-opaque p-6 rounded-2xl space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-600" /> Dot output pages
          </h3>
          {!selectedDot ? (
            <p className="text-xs text-slate-500">Select a Dot to see the pages in its Space.</p>
          ) : pages.length === 0 ? (
            <p className="text-xs text-slate-500">No pages in this Dot&apos;s Space yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pages.map((page) => (
                <li key={page.id}>
                  <button
                    type="button"
                    onClick={() => setOpenPage(openPage?.id === page.id ? null : page)}
                    className="w-full text-left py-2 text-sm text-slate-700 hover:text-indigo-700 cursor-pointer"
                  >
                    {page.title}
                    <span className="block text-[11px] text-slate-400">
                      Updated {new Date(page.updatedAt).toLocaleString()}
                    </span>
                  </button>
                  {openPage?.id === page.id && (
                    <pre className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 whitespace-pre-wrap max-h-96 overflow-auto mb-2">
                      {page.content ?? ''}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
