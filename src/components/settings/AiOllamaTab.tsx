'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Bot, RefreshCw, CheckCircle2, XCircle, Play, Copy, Check, AlertTriangle } from 'lucide-react'

interface OllamaStatus {
  ok: boolean
  host: string
  latencyMs?: number
  defaultModel: string
  models: string[]
  error?: string
}

/**
 * Settings → AI copilot. Status and sample generation both go through the
 * server's /api/ai/ollama, which is what the campaign editor uses. The old
 * tab always showed "connected" and "generated" one of three canned emails
 * (with invented claims like "99.2% inbox placement").
 */
export function AiOllamaTab() {
  const [status, setStatus] = useState<OllamaStatus | null>(null)
  const [checking, setChecking] = useState(false)
  const [model, setModel] = useState('')
  const [brief, setBrief] = useState('Short cold email to a logistics company asking for a quick call about their outbound email setup')
  const [output, setOutput] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const check = useCallback(async () => {
    setChecking(true)
    try {
      const res = await fetch('/api/ai/ollama', { cache: 'no-store' })
      const body = (await res.json().catch(() => null)) as OllamaStatus | null
      if (!body) throw new Error(`HTTP ${res.status}`)
      setStatus(body)
      setModel((current) => current || (body.models.includes(body.defaultModel) ? body.defaultModel : body.models[0] || body.defaultModel))
    } catch (err) {
      setStatus({ ok: false, host: '', defaultModel: '', models: [], error: err instanceof Error ? err.message : String(err) })
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    check()
  }, [check])

  const generate = async () => {
    setGenerating(true)
    setGenError(null)
    setOutput(null)
    try {
      const res = await fetch('/api/ai/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: brief, mode: 'generate', model: model || undefined }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.success) throw new Error(body.offlineNotice || body.error || `HTTP ${res.status}`)
      setOutput(body.text)
    } catch (err) {
      setGenError(err instanceof Error ? err.message : String(err))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Bot className="w-4 h-4 text-purple-600" />
            <span>AI Copilot (Ollama)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            The campaign editor&apos;s write / rewrite / spintax buttons call a self-hosted Ollama model from the server.
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={check}
          className="px-4 py-2 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>Check connection</span>
        </button>
      </div>

      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Server endpoint: <span className="font-mono text-slate-900">{status?.host || '…'}</span>
          </div>
          {status &&
            (status.ok ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Connected · {status.latencyMs} ms
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                <XCircle className="w-3.5 h-3.5" />
                Not reachable
              </span>
            ))}
        </div>

        {status && !status.ok && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              The server can&apos;t reach Ollama ({status.error || 'no answer'}), so the AI buttons in the campaign editor are unavailable and copy
              has to be written by hand. To enable them, run Ollama where the server can reach it and set <code className="font-mono">OLLAMA_HOST</code>{' '}
              in the dashboard&apos;s environment.
            </span>
          </div>
        )}

        {status?.ok && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <label htmlFor="ollama-model" className="font-semibold text-slate-700">
              Model for the test below
            </label>
            <select
              id="ollama-model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-xs"
            >
              {status.models.length === 0 && <option value={status.defaultModel}>{status.defaultModel} (not pulled)</option>}
              {status.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Try a generation</h3>
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={3}
          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-purple-400"
        />
        <button
          type="button"
          onClick={generate}
          disabled={generating || !brief.trim() || !status?.ok}
          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {generating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{generating ? 'Generating…' : 'Generate'}</span>
        </button>
        {!status?.ok && <p className="text-[11px] text-slate-400">Available once Ollama is reachable.</p>}
        {genError && <p className="text-[11px] text-rose-700">{genError}</p>}
        {output && (
          <div className="relative">
            <pre className="whitespace-pre-wrap text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 pr-16">{output}</pre>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(output)
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }}
              className="absolute top-2 right-2 p-1.5 rounded-lg border border-slate-200 bg-white text-[11px] flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
