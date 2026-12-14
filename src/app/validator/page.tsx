'use client'

import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  ShieldCheck,
  UploadCloud,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  Search,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Ban,
  Loader2,
  Sparkles,
  Users,
  Trash2,
  StopCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { parseContactsFile } from '@/lib/csv-importer'
import {
  parseRawEmailInput,
  runBulkEmailValidation,
  buildCleanCsv,
  downloadAuditedWorkbook,
  type BulkValidationProgress,
  type BulkValidationSummary,
  type RawValidationRow,
  type ValidationStatus,
} from '@/lib/email-validator'
import { useLeadsStore, type Lead } from '@/lib/leads-store'

const PAGE_SIZE = 100

const STATUS_META: Record<
  ValidationStatus,
  { label: string; badge: string; category: 'clean' | 'risky' | 'rejected' }
> = {
  deliverable: {
    label: 'Verified Deliverable',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    category: 'clean',
  },
  unverified: {
    label: 'Unverified',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    category: 'risky',
  },
  undeliverable: {
    label: 'Undeliverable',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    category: 'rejected',
  },
  'role-account': {
    label: 'Role Account',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    category: 'risky',
  },
  risky: {
    label: 'Risky / Catch-All',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    category: 'risky',
  },
  disposable: {
    label: 'Disposable',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    category: 'rejected',
  },
  'no-mail-server': {
    label: 'No Mail Server',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    category: 'rejected',
  },
  'likely-typo': {
    label: 'Likely Typo',
    badge: 'bg-orange-50 text-orange-700 border-orange-200',
    category: 'rejected',
  },
  suppressed: {
    label: 'Suppressed',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    category: 'rejected',
  },
  reserved: {
    label: 'Reserved / Trap',
    badge: 'bg-rose-50 text-rose-800 border-rose-300',
    category: 'rejected',
  },
  'invalid-syntax': {
    label: 'Invalid Syntax',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    category: 'rejected',
  },
  duplicate: {
    label: 'Duplicate',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    category: 'rejected',
  },
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  const s = Math.round(ms / 100) / 10
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = Math.round(s % 60)
  return `${m}m ${rem}s`
}

export default function EmailValidatorPage() {
  const [mode, setMode] = useState<'file' | 'paste'>('file')
  const [pasteInput, setPasteInput] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [includeRoleInExport, setIncludeRoleInExport] = useState(false)
  const [verifier, setVerifier] = useState<{
    configured: boolean
    online: boolean
    detail: string | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/leads/verify')
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok) {
          setVerifier({ configured: false, online: false, detail: null, error: body?.error || `HTTP ${res.status}` })
          return
        }
        setVerifier({
          configured: Boolean(body?.configured),
          online: body?.status?.online === true,
          detail: body?.status?.detail ?? null,
          error: body?.statusError ?? null,
        })
      })
      .catch((err) => {
        if (!cancelled) setVerifier({ configured: false, online: false, detail: null, error: String(err) })
      })
    return () => {
      cancelled = true
    }
  }, [])

  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<BulkValidationProgress | null>(null)
  const [summary, setSummary] = useState<BulkValidationSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [statusFilter, setStatusFilter] = useState<'all' | ValidationStatus>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [copied, setCopied] = useState(false)
  const [isSavingLeads, setIsSavingLeads] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addLeads = useLeadsStore((s) => s.addLeads)

  const startValidation = async (rows: RawValidationRow[], label?: string) => {
    if (rows.length === 0) {
      setError('No email addresses found to validate.')
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setIsRunning(true)
    setError(null)
    setSummary(null)
    setSaveMessage(null)
    setStatusFilter('all')
    setSearchQuery('')
    setPage(1)
    if (label) setFileName(label)

    try {
      const result = await runBulkEmailValidation(rows, {
        domainBatchSize: 500,
        suppressionBatchSize: 5000,
        domainConcurrency: 2,
        verifyMailboxes: true,
        label: label || fileName || 'Validator',
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      })
      setSummary(result)
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setError('Validation cancelled.')
      } else {
        setError(err instanceof Error ? err.message : 'Validation failed.')
      }
    } finally {
      setIsRunning(false)
    }
  }

  const handleFile = async (file: File) => {
    setError(null)
    setSummary(null)
    setFileName(file.name)
    setIsRunning(true)
    setProgress({
      phase: 'parsing',
      label: `Parsing ${file.name}...`,
      completed: 0,
      total: 100,
      percent: 5,
      emailsPerSec: null,
      etaSeconds: null,
    })
    try {
      const parsed = await parseContactsFile(file)
      const rows: RawValidationRow[] = parsed.contacts.map((c) => ({
        email: c.email,
        firstName: c.firstName,
        lastName: c.lastName,
        company: c.company,
        phone: c.phone,
      }))
      await startValidation(rows, file.name)
    } catch (err) {
      setIsRunning(false)
      setError(err instanceof Error ? err.message : 'Failed to parse uploaded file.')
    }
  }

  const handlePasteSubmit = () => {
    const rows = parseRawEmailInput(pasteInput)
    startValidation(rows, `${rows.length.toLocaleString()} pasted addresses`)
  }

  const handleCancel = () => {
    abortRef.current?.abort()
  }

  const handleReset = () => {
    abortRef.current?.abort()
    setIsRunning(false)
    setProgress(null)
    setSummary(null)
    setError(null)
    setFileName(null)
    setPasteInput('')
    setSaveMessage(null)
    setStatusFilter('all')
    setSearchQuery('')
    setPage(1)
  }

  const filteredRecords = useMemo(() => {
    if (!summary) return []
    const q = searchQuery.trim().toLowerCase()
    return summary.records.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (q && !r.email.includes(q) && !(r.company || '').toLowerCase().includes(q) && !r.reason.toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [summary, statusFilter, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageRecords = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE
    return filteredRecords.slice(start, start + PAGE_SIZE)
  }, [filteredRecords, currentPage])

  const handleDownloadCsv = () => {
    if (!summary) return
    const csv = buildCleanCsv(summary.records, includeRoleInExport)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `clean-leads-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleCopyClean = async () => {
    if (!summary) return
    const clean = summary.records
      .filter((r) => r.status === 'deliverable' || (includeRoleInExport && r.status === 'role-account'))
      .map((r) => r.email)
      .join('\n')
    await navigator.clipboard.writeText(clean)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSaveToLeads = async () => {
    if (!summary) return
    const clean = summary.records.filter(
      (r) => r.status === 'deliverable' || (includeRoleInExport && r.status === 'role-account')
    )
    if (clean.length === 0) return
    setIsSavingLeads(true)
    setSaveMessage(null)
    try {
      const leadsToAdd: Lead[] = clean.map((r, i) => ({
        id: `val-${Date.now()}-${i}`,
        email: r.email,
        firstName: r.firstName || '',
        lastName: r.lastName || '',
        company: r.company || '',
        phone: r.phone || '',
        status: 'active',
        tags: ['validated'],
        score: r.score,
        addedAt: new Date().toISOString(),
        lastActivity: new Date().toISOString(),
        customFields: {},
      }))
      await addLeads(leadsToAdd)
      setSaveMessage(`Saved ${leadsToAdd.length.toLocaleString()} clean leads to your Leads database.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save leads.')
    } finally {
      setIsSavingLeads(false)
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-bold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>100k-Scale List Hygiene Engine</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Email ID Validator
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Syntax, duplicates, disposable and typo domains, DNS MX and suppression are checked here; then every
            remaining address goes to the mailbox verifier. Only addresses whose mailbox is confirmed to exist count
            as deliverable. Results are cached for 30 days, so re-running a list doesn&apos;t pay twice.
          </p>
        </div>

        {(summary || fileName) && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>New Validation</span>
          </button>
        )}
      </div>

      {/* Mode Switcher + Input Panel */}
      <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-full border border-slate-200/60">
            <button
              type="button"
              onClick={() => setMode('file')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                mode === 'file' ? 'bg-[#0A041A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Bulk File Upload (5k–100k+)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                mode === 'paste' ? 'bg-[#0A041A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Quick Single / Paste Check</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2 text-xs text-slate-600" role="status">
            {verifier === null ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking mailbox verifier...</span>
              </>
            ) : verifier.configured && verifier.online ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  Mailbox checker online: <strong>{verifier.detail}</strong>. Other providers stay &ldquo;Unverified&rdquo;.
                </span>
              </>
            ) : verifier.configured ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Mailbox checker offline (is the checker PC on?): results will be &ldquo;Unverified&rdquo;</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>No mailbox verifier configured: results will be &ldquo;Unverified&rdquo;, not deliverable</span>
              </>
            )}
          </div>
        </div>

        {mode === 'file' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              const dropped = e.dataTransfer.files?.[0]
              if (dropped) handleFile(dropped)
            }}
            onClick={() => !isRunning && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition-all cursor-pointer ${
              isDragging
                ? 'border-[#3382F9] bg-blue-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
            } ${isRunning ? 'opacity-60 pointer-events-none' : ''}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
                e.target.value = ''
              }}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6 text-[#3382F9]" />
            </div>
            <p className="text-sm font-bold text-slate-900">
              Drop your CSV, Excel (.xlsx/.xls), or TXT lead list here — or click to browse
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Runs automatically end-to-end with domain-deduplicated DNS batching (500 domains/batch) &amp; chunked
              suppression checks (5,000 emails/batch). Handles 5k, 10k, 50k, and 100k+ leads smoothly.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              rows={5}
              placeholder="Paste one or more email addresses (newline, comma, or semicolon separated)&#10;e.g. alex@stripe.com, info@company.io, test@mailinator.com, jane@gmial.com"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#3382F9]/30 focus:border-[#3382F9]"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Supports bare emails, CSV lines, and <code className="text-slate-700">Name &lt;email@domain.com&gt;</code>
              </span>
              <button
                type="button"
                disabled={isRunning || !pasteInput.trim()}
                onClick={handlePasteSubmit}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0A041A] text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Validate Emails</span>
              </button>
            </div>
          </div>
        )}

        {/* Live Progress Bar */}
        {isRunning && progress && (
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Loader2 className="w-4 h-4 animate-spin text-[#3382F9]" />
                <span>{progress.label}</span>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
                {progress.emailsPerSec !== null && <span>{progress.emailsPerSec.toLocaleString()}/s</span>}
                {progress.etaSeconds !== null && <span>~{progress.etaSeconds}s left</span>}
                <span className="font-bold text-slate-900">{progress.percent}%</span>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-white overflow-hidden border border-blue-100">
              <div
                className="h-full bg-[#3382F9] transition-all duration-200"
                style={{ width: `${Math.max(3, progress.percent)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saveMessage && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}
      </section>

      {/* Results Dashboard */}
      {summary && (
        <section className="space-y-5">
          {/* Top KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Hygiene Grade</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-3xl font-black ${
                    summary.hygieneGrade === 'A' || summary.hygieneGrade === 'B'
                      ? 'text-emerald-600'
                      : summary.hygieneGrade === 'C'
                        ? 'text-amber-600'
                        : 'text-rose-600'
                  }`}
                >
                  {summary.hygieneGrade}
                </span>
                <span className="text-sm font-bold text-slate-700">{summary.hygieneScore}% clean</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.counts.total.toLocaleString()} rows in {formatDuration(summary.durationMs)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Verified Deliverable</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {summary.counts.deliverable.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.mailboxVerification.configured
                  ? 'mailbox confirmed by its own mail server'
                  : 'no verifier configured'}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">Unverified &amp; Risky</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {(summary.counts.unverified + summary.counts.roleAccount + summary.counts.risky).toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.counts.unverified.toLocaleString()} unverified &middot; {summary.counts.roleAccount.toLocaleString()} role &middot;{' '}
                {summary.counts.risky.toLocaleString()} catch-all/risky
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-200/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600">Rejected / Undeliverable</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {(
                  summary.counts.undeliverable +
                  summary.counts.noMailServer +
                  summary.counts.disposable +
                  summary.counts.likelyTypo +
                  summary.counts.suppressed +
                  summary.counts.reserved +
                  summary.counts.invalidSyntax
                ).toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.counts.undeliverable.toLocaleString()} dead mailbox &middot; {summary.counts.noMailServer.toLocaleString()} dead MX &middot;{' '}
                {summary.counts.disposable.toLocaleString()} disposable
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 col-span-2 lg:col-span-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Dedup &amp; Domains</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {summary.uniqueDomainsChecked.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                unique domains &middot; {summary.counts.duplicate.toLocaleString()} duplicates removed
              </div>
            </div>
          </div>

          {summary.warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
              {summary.warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Action / Export Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRoleInExport}
                onChange={(e) => setIncludeRoleInExport(e.target.checked)}
                className="rounded border-slate-300 text-[#0A041A] focus:ring-0"
              />
              <span>Include role accounts (info@, sales@, etc.) in clean export &amp; save</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0A041A] text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Clean CSV</span>
              </button>

              <button
                type="button"
                onClick={() => downloadAuditedWorkbook(summary, (fileName || 'leads').replace(/\.[^.]+$/, ''))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Full Audited Excel (.xlsx)</span>
              </button>

              {summary.counts.deliverable <= 5000 && (
                <button
                  type="button"
                  onClick={handleCopyClean}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Clean'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSavingLeads || summary.counts.deliverable === 0}
                onClick={handleSaveToLeads}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#3382F9] text-white text-xs font-bold hover:bg-blue-600 disabled:opacity-50 cursor-pointer"
              >
                {isSavingLeads ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
                <span>Save Clean to Leads</span>
              </button>
            </div>
          </div>

          {/* Filter Pills + Search + Paginated Table */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', `All (${summary.counts.total.toLocaleString()})`],
                    ['deliverable', `Deliverable (${summary.counts.deliverable.toLocaleString()})`],
                    ['unverified', `Unverified (${summary.counts.unverified.toLocaleString()})`],
                    ['undeliverable', `Undeliverable (${summary.counts.undeliverable.toLocaleString()})`],
                    ['risky', `Risky (${summary.counts.risky.toLocaleString()})`],
                    ['role-account', `Role (${summary.counts.roleAccount.toLocaleString()})`],
                    ['no-mail-server', `No MX (${summary.counts.noMailServer.toLocaleString()})`],
                    ['disposable', `Disposable (${summary.counts.disposable.toLocaleString()})`],
                    ['likely-typo', `Typo (${summary.counts.likelyTypo.toLocaleString()})`],
                    ['suppressed', `Suppressed (${summary.counts.suppressed.toLocaleString()})`],
                    ['reserved', `Reserved (${summary.counts.reserved.toLocaleString()})`],
                    ['invalid-syntax', `Syntax (${summary.counts.invalidSyntax.toLocaleString()})`],
                    ['duplicate', `Duplicate (${summary.counts.duplicate.toLocaleString()})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(key)
                      setPage(1)
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                      statusFilter === key
                        ? 'bg-[#0A041A] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-64 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Filter by email, company, reason..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-full border border-slate-200 text-xs focus:outline-none focus:border-[#3382F9]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Score</th>
                    <th className="py-2.5 px-4">Diagnostic Reason</th>
                    <th className="py-2.5 px-4">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {pageRecords.map((rec) => {
                    const meta = STATUS_META[rec.status]
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                          {rec.email || '(empty)'}
                          {rec.typoOf && (
                            <span className="ml-2 text-[11px] font-sans font-semibold text-orange-700">
                              &rarr; {rec.email.split('@')[0]}@{rec.typoOf}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badge}`}>
                            {meta.category === 'clean' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : meta.category === 'risky' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : rec.status === 'suppressed' ? (
                              <Ban className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-700">{rec.score}</td>
                        <td className="py-2.5 px-4 text-slate-600">{rec.reason}</td>
                        <td className="py-2.5 px-4 text-[11px] text-slate-500">
                          {rec.isDisposable
                            ? 'Burner'
                            : rec.isRoleAccount
                              ? 'Role'
                              : rec.isFreeProvider
                                ? 'Consumer'
                                : rec.domain
                                  ? 'Business'
                                  : '—'}
                        </td>
                      </tr>
                    )
                  })}
                  {pageRecords.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No matching email records.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>
                Showing{' '}
                <strong>
                  {filteredRecords.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, filteredRecords.length)}
                </strong>{' '}
                of <strong>{filteredRecords.length.toLocaleString()}</strong> results
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 font-semibold">
                  Page {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
