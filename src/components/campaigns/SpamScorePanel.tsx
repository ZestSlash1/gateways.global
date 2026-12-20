'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, AlertTriangle, RotateCw } from 'lucide-react'
import { SPAM_THRESHOLDS, type SpamScoreResult } from '@/lib/spam-verdict'

export type SpamCheckRequest =
  | { subject: string; bodyTemplate: string; fromMailbox: string; trackOpens?: boolean }
  | { campaignId: string }

/**
 * Scores the email with rspamd (/api/campaigns/spam-check) and shows what
 * the copy adds on top of the domain's baseline, plus the rules that fired.
 * `request` is null while there's nothing to score (e.g. no mailbox chosen).
 */
export function SpamScorePanel({
  request,
  autoRun = false,
  onResult,
}: {
  request: SpamCheckRequest | null
  autoRun?: boolean
  onResult?: (result: SpamScoreResult | null) => void
}) {
  const [result, setResult] = useState<SpamScoreResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const activeRequest = React.useRef<AbortController | null>(null)
  const key = request ? JSON.stringify(request) : ''

  const run = useCallback(async () => {
    if (!key) return
    const controller = new AbortController()
    activeRequest.current?.abort()
    activeRequest.current = controller
    setResult(null)
    onResult?.(null)
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/campaigns/spam-check', {
        method: 'POST',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
        headers: { 'content-type': 'application/json' },
        body: key,
      })
      const body = await res.json().catch(() => ({}))
      if (controller.signal.aborted) return
      if (!res.ok || !body.ok) throw new Error(body.error || `HTTP ${res.status}`)
      setResult(body as SpamScoreResult)
      onResult?.(body as SpamScoreResult)
    } catch (err) {
      if (controller.signal.aborted) return
      setResult(null)
      onResult?.(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
    // onResult is a callback prop; re-running on its identity would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (autoRun) void run()
    return () => { activeRequest.current?.abort() }
  }, [autoRun, run])

  const tone =
    result?.verdict === 'block'
      ? 'bg-rose-50 border-rose-200 text-rose-800'
      : result?.verdict === 'warn'
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : 'bg-emerald-50 border-emerald-200 text-emerald-800'

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#3382F9]" />
          <h3 className="text-sm font-bold text-slate-900">Spam Check</h3>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={!request || loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto"
        >
          <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {result || error ? 'Re-check' : 'Check'}
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Scored by the spam filter on our mail server (rspamd), as a Gmail recipient would receive it. Launch is blocked if the
        copy adds {SPAM_THRESHOLDS.contentBlock}+ points over a plain email from the same mailbox, or the total reaches{' '}
        {SPAM_THRESHOLDS.totalBlock}. Spintax picks one variant per check.
      </p>

      {!request && <p className="text-xs text-slate-500">Select a sending mailbox to run the check.</p>}
      {loading && !result && <p className="text-xs text-slate-500">Scoring…</p>}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Spam check could not run: {error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-2">
          <div className={`p-3 rounded-xl border text-xs font-semibold ${tone}`}>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>Content: {result.content >= 0 ? '+' : ''}{result.content}</span>
              <span>Domain baseline: {result.baseline}</span>
              <span>Total: {result.total}</span>
              <span className="uppercase">{result.verdict === 'ok' ? 'Pass' : result.verdict === 'warn' ? 'Warning' : 'Blocked'}</span>
            </div>
            <div className="mt-1 font-medium">{result.reason}</div>
          </div>
          {result.symbols.length > 0 && (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-[11px]">
              {result.symbols.map((s) => (
                <div key={s.name} className="flex items-start justify-between gap-3 px-3 py-1.5">
                  <div>
                    <span className="font-mono text-slate-800">{s.name}</span>
                    {s.fromBaseline && <span className="ml-2 text-slate-400">(domain, not the copy)</span>}
                    {s.description && <div className="text-slate-500">{s.description}</div>}
                  </div>
                  <span className={`font-mono shrink-0 ${s.score > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {s.score > 0 ? '+' : ''}
                    {s.score}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
