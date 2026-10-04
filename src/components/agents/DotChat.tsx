'use client'

import React, { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Bot, Send, FileText } from 'lucide-react'
import { agentsApi, describeModel, errorText, inputClass, primaryButton, type Workspace } from './agents-api'

interface PageSummary {
  id: string
  spaceId: string
  title: string
  content?: string
  updatedAt: number
}

interface Props {
  workspace: Workspace
  dotId: string
  dotModels: Record<string, string>
  blocked: boolean
  onDotChange: (dotId: string) => void
}

export function DotChat({ workspace, dotId, dotModels, blocked, onDotChange }: Props) {
  const [prompt, setPrompt] = useState('')
  const [threadId, setThreadId] = useState<string | undefined>()
  const [reply, setReply] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [turnError, setTurnError] = useState<string | null>(null)
  const [pages, setPages] = useState<PageSummary[]>([])
  const [openPage, setOpenPage] = useState<PageSummary | null>(null)
  const [pagesKey, setPagesKey] = useState(0)

  const selectedDot = workspace.dots.find((dot) => dot.id === dotId)
  const spaceId = selectedDot?.spaceId

  // The page renders this with key={dotId}, so switching Dots starts fresh state.
  useEffect(() => {
    if (!spaceId) return
    let cancelled = false
    agentsApi<PageSummary[]>(`spaces/${encodeURIComponent(spaceId)}/pages`)
      .then((data) => !cancelled && setPages(data))
      .catch(() => !cancelled && setPages([]))
    return () => {
      cancelled = true
    }
  }, [spaceId, pagesKey])

  const send = async () => {
    if (!dotId || prompt.trim().length < 3) return
    setSending(true)
    setTurnError(null)
    try {
      const data = await agentsApi<{ threadId: string; text: string }>('conduit/turn', 'POST', {
        dotId,
        prompt: prompt.trim(),
        threadId,
      })
      setThreadId(data.threadId)
      setReply(data.text)
      setPrompt('')
      setPagesKey((key) => key + 1)
    } catch (err) {
      setTurnError(errorText(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="card-opaque p-6 rounded-2xl space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Bot className="w-4 h-4 text-indigo-600" /> Ask a Dot
        </h3>
        <select value={dotId} onChange={(e) => onDotChange(e.target.value)} className={inputClass} aria-label="Dot">
          {workspace.dots.map((dot) => (
            <option key={dot.id} value={dot.id}>
              {dot.name}
            </option>
          ))}
        </select>
        {selectedDot && (
          <p className="text-[11px] text-slate-500 line-clamp-2">
            {describeModel(dotModels[selectedDot.id])} · {selectedDot.instructions}
          </p>
        )}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="e.g. Review today's bounce rates and propose pausing any campaign above 2%."
          className={inputClass}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400">
            {threadId ? 'Continuing this conversation' : 'Starts a new conversation'}
          </span>
          <button
            type="button"
            onClick={send}
            disabled={sending || !dotId || prompt.trim().length < 3 || blocked}
            className={primaryButton}
          >
            <Send className="w-3.5 h-3.5" /> {sending ? 'Working…' : 'Send'}
          </button>
        </div>
        {sending && (
          <p className="text-[11px] text-slate-400">
            A Dot may call several tools; this can take a minute, longer if it falls back to Bonsai.
          </p>
        )}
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
                  <span className="block text-[11px] text-slate-400">Updated {new Date(page.updatedAt).toLocaleString()}</span>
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
  )
}
