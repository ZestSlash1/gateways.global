'use client'

import { VerificationQueue } from './VerificationQueue'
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
  Users,
  StopCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { reviewLists, type BatchResult, type ReviewList } from '@/lib/list-batch'
import { parseAndValidateContacts, parseContactsFile } from '@/lib/csv-importer'
import {
  evidenceLabel,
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
  const [reviewing, setReviewing] = useState(false)
  const [batch, setBatch] = useState<ReviewList[]>([])
  const [reports, setReports] = useState<BatchResult | null>(null)
  const [updates, setUpdates] = useState<Record<number, BulkValidationProgress>>({})
  const [sheets, setSheets] = useState<{file: File; names: string[]}[]>([])
  const [workbook, setWorkbook] = useState<{ file: File; sheets: string[] } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [includeRoleInExport, setIncludeRoleInExport] = useState(false)
  const [provider, setProvider] = useState('hygiene')
  const [invite, setInvite] = useState('')
  const [inviteError, setInviteError] = useState('')
  const resultsRef = useRef<HTMLElement>(null)
  const createInvite = async (email: string) => {
    setInvite('')
    setInviteError('')
    if (!window.confirm('Create a one-day confirmation link for ' + email + '? Only share it with the owner on request. No email will be sent now.')) return
    try {
      const response = await fetch('/api/mailbox-confirmation', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'invite', email }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setInvite(data.url)
    } catch (err) { setInviteError(err instanceof Error ? err.message : 'Could not create link') }
    resultsRef.current?.scrollIntoView()
  }
  const [verifier, setVerifier] = useState<{
    configured: boolean
    online: boolean
    detail: string | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/leads/verify?provider=' + provider)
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
  }, [provider])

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

  const startValidation = async (rows: RawValidationRow[], label?: string, retryUnknown = false, selected = provider) => {
    if (rows.length === 0 || rows.length > 100_000) {
      setError(rows.length ? 'This list exceeds 100,000 rows. Split it into smaller files and try again.' : 'No email addresses found. Check the column heading or choose another sheet.')
      setIsRunning(false)
      return
    }
    setInvite('')
    setInviteError('')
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
        provider: selected, retryUnknown,
        label: label || fileName || 'Validator',
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      })
      setSummary(result)
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ block: 'start' }))
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setError('Stopped watching. Submitted jobs can be cancelled from the queue.')
      } else {
        setError(err instanceof Error ? err.message : 'Validation failed.')
      }
    } finally {
      setIsRunning(false)
    }
  }

  const handleFile = async (file: File, sheetName?: string) => {
    setWorkbook(null)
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
      if (/\.txt$/i.test(file.name)) {
        const text = await file.text()
        if (!/^[^\r\n@]*\b(?:e[-_ ]?)?mail\b/i.test(text.trim())) {
          await startValidation(parseRawEmailInput(text), file.name)
          return
        }
      }
      const parsed = await parseContactsFile(file, { sheetName })
      if (!sheetName && parsed.sheetNames.length > 1) {
        setWorkbook({ file, sheets: parsed.sheetNames })
        setIsRunning(false)
        setProgress(null)
        return
      }
      const rows: RawValidationRow[] = parsed.contacts.map((c) => ({
        email: c.email,
        firstName: c.firstName,
        lastName: c.lastName,
        company: c.company,
        phone: c.phone,
      }))
      await startValidation(rows, sheetName ? file.name + ' · ' + sheetName : file.name)
    } catch (err) {
      setIsRunning(false)
      setError(err instanceof Error ? err.message : 'Failed to parse uploaded file.')
    }
  }

  const handlePasteSubmit = () => {
    try {
      const firstLine = pasteInput.trim().split(/\r?\n/, 1)[0]
      const rows = !firstLine.includes('@') && /e?[-_ ]?mail/i.test(firstLine)
        ? parseAndValidateContacts(pasteInput).contacts
        : parseRawEmailInput(pasteInput)
      void startValidation(rows, `${rows.length.toLocaleString()} pasted addresses`)
    } catch {
      setError('Could not read the pasted data. Use an email column or one address per line.')
    }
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
    setWorkbook(null)
    setBatch([])
    setReports(null)
    setSheets([])
    setUpdates({})
    setFileName(null)
    setPasteInput('')
    setSaveMessage(null)
    setStatusFilter('all')
    setSearchQuery('')
    setPage(1)
  }

  const handleFiles = async (files: File[]) => {
    if (isRunning || !files.length) return
    handleReset()
    if (files.length === 1) return handleFile(files[0])
    setFileName(files.length + ' lists')
    setIsRunning(true)
    const lists: ReviewList[] = []
    const choices: typeof sheets = []
    let total = 0
    try {
      for (const file of files) {
        const text = /\.txt$/i.test(file.name) ? await file.text() : ''
        const parsed = text && !/^[^\r\n@]*\b(?:e[-_ ]?)?mail\b/i.test(text.trim())
          ? { contacts: parseRawEmailInput(text), sheetNames: [] }
          : await parseContactsFile(file)
        const names = parsed.sheetNames.length > 1 ? parsed.sheetNames : []
        choices.push({ file, names })
        const rows = names.length ? [] : parsed.contacts
        if (!names.length && (!rows.length || rows.length > 100000)) throw new Error(file.name + ' needs 1 to 100,000 rows.')
        total += rows.length
        if (total > 300000) throw new Error('Select up to 300,000 rows per batch.')
        lists.push({ label: file.name, rows })
      }
      setSheets(choices)
      setBatch(lists)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the selected files.')
    } finally { setIsRunning(false) }
  }

  const chooseSheet = async (index: number, sheetName: string) => {
    const file = sheets[index].file
    setIsRunning(true)
    setError(null)
    try {
      const { contacts } = await parseContactsFile(file, { sheetName })
      if (!contacts.length || contacts.length > 100000) throw new Error('Select a sheet with 1 to 100,000 rows.')
      setBatch(prev => prev.map((list, i) => i === index ? { label: file.name + ' / ' + sheetName, rows: contacts } : list))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this sheet.')
    } finally { setIsRunning(false) }
  }

  const viewReport = (report: BulkValidationSummary, label: string) => {
    setSummary(report)
    setFileName(label)
    setSaveMessage(null)
    setInvite('')
    setInviteError('')
    setSearchQuery('')
    setStatusFilter('all')
    setPage(1)
  }

  const runBatch = async (selected: string) => {
    const controller = new AbortController()
    abortRef.current = controller
    setIsRunning(true)
    setReviewing(true)
    setReports(null)
    setSummary(null)
    setError(null)
    setUpdates({})
    try {
      const result = await reviewLists(batch, { provider: selected, signal: controller.signal },
        (i, p) => setUpdates(prev => ({ ...prev, [i]: p })))
      setReports(result)
      viewReport(result.combined, 'Combined lists')
    } catch (err) {
      controller.abort()
      setError(err instanceof Error && err.name !== 'AbortError' ? err.message : 'Review stopped. Accepted jobs remain in the queue.')
    } finally { setIsRunning(false); setReviewing(false) }
  }

  const filteredRecords = useMemo(() => {
    if (!summary) return []
    const q = searchQuery.trim().toLowerCase()
    return summary.records.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (q && !r.email.includes(q) && !(r.company || '').toLowerCase().includes(q) && ![r.reason, r.mailHost, r.evidence, evidenceLabel(r)].some(v => v?.toLowerCase().includes(q))) {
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
    a.download = (batch.length ? fileName?.replace(/[^\w.-]+/g, '-') + '-' : '') + `clean-leads-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleCopyClean = async () => {
    if (!summary) return
    const clean = summary.records
      .filter((r) => r.status === 'deliverable' || (includeRoleInExport && r.mailboxVerified && r.status === 'role-account'))
      .map((r) => r.email)
      .join('\n')
    await navigator.clipboard.writeText(clean)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSaveToLeads = async () => {
    if (!summary) return
    const clean = summary.records.filter(
      (r) => r.status === 'deliverable' || (includeRoleInExport && r.mailboxVerified && r.status === 'role-account')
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
      const { inserted } = await addLeads(leadsToAdd)
      setSaveMessage(`Saved ${inserted.toLocaleString()} clean leads to your Leads database.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save leads.')
    } finally {
      setIsSavingLeads(false)
    }
  }

  return (
    <div className="ops-page">
      <header className="ops-heading">
        <div><h1>Verification</h1><p>Review any domain now. Run optional Google mailbox checks in the background.</p></div>
        {(summary || fileName) && !isRunning && <button className="ops-button" onClick={handleReset}>New list</button>}
      </header>
      <VerificationQueue provider={provider} running={isRunning} onReview={(emails, label) => {
        handleReset()
        setProvider('hygiene')
        void startValidation(emails.map(email => ({ email })), label, false, 'hygiene')
      }}/>
      <section className="ops-panel">
        <div className="ops-panel-head">
          <div><h2>Check a list</h2><p>Syntax and MX → suppression and history → fresh cache → remaining mailboxes</p></div>
          <label className="flex items-center gap-2 text-sm font-medium">Provider
            <select className="ops-button max-w-full" disabled={isRunning} value={provider} onChange={e => setProvider(e.target.value)}>
              <option value="hygiene">Fast review · All domains</option>
              <option value="smtp-checker">Google MX · Background checks</option>

            </select>
          </label>
        </div>
        <div className="ops-body space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex gap-2">
              <button className="ops-button" data-variant={mode === 'file' ? 'primary' : undefined} disabled={isRunning} onClick={() => setMode('file')}><FileSpreadsheet size={15}/>Upload file</button>
              <button className="ops-button" data-variant={mode === 'paste' ? 'primary' : undefined} disabled={isRunning} onClick={() => { if (batch.length) handleReset(); setMode('paste') }}>Paste addresses</button>
            </div>
            <span role="status" className="text-sm text-muted-foreground">{provider === 'hygiene' ? 'Checks syntax, mail routing, suppression, history and cached results. No new mailbox checks.' : !verifier ? 'Checking provider…' : verifier.error || verifier.detail || 'Checker offline. Cached results remain available.'}</span>
          </div>
        {mode === 'file' ? (
          <div
            role="button" tabIndex={0}
            onKeyDown={e => { if (!isRunning && ['Enter',' '].includes(e.key)) { e.preventDefault(); fileInputRef.current?.click() } }}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              void handleFiles(Array.from(e.dataTransfer.files))
            }}
            onClick={() => !isRunning && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-8 sm:p-10 text-center transition-all cursor-pointer ${
              isDragging
                ? 'border-[#3382F9] bg-blue-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
            } ${isRunning ? 'opacity-60 pointer-events-none' : ''}`}
          >
            <input
              ref={fileInputRef}
              type="file" multiple
              accept=".csv,.tsv,.xlsx,.xls,.txt"
              onChange={(e) => {
                void handleFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 shadow-xs flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6 text-primary" />
            </div>
            <p className="text-sm font-bold text-slate-900">
              Drop one or more CSV, TSV, Excel or TXT files here or click to browse
            </p>
            <p className="text-xs text-slate-500 mt-1">
              100,000 rows per file, 300,000 per batch. Up to three reviews at once. Existing leads and prior replies are skipped before any new checks.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              rows={5}
              aria-label="Email addresses" placeholder="Paste one or more email addresses (newline, comma, or semicolon separated)&#10;e.g. alex@stripe.com, info@company.io, test@mailinator.com, jane@gmial.com"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#3382F9]/30 focus:border-[#3382F9]"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Supports bare emails, CSV lines, and <code className="text-slate-700">Name &lt;email@domain.com&gt;</code>
              </span>
              <button
                type="button"
                disabled={isRunning || !pasteInput.trim()}
                onClick={handlePasteSubmit}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-primary text-primary-foreground text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Validate Emails</span>
              </button>
            </div>
          </div>
        )}

        {workbook && mode === 'file' && <div className="space-y-2">
          <p className="text-sm font-medium">Choose a sheet from {workbook.file.name}</p>
          <div className="flex flex-wrap gap-2">{workbook.sheets.map(name =>
            <button key={name} type="button" className="ops-button" disabled={isRunning}
              onClick={() => handleFile(workbook.file, name)}>{name}</button>)}</div>
        </div>}
        {batch.length > 0 && <div className="ops-body space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <strong>{batch.length} lists</strong>
            <button className="ops-button" data-variant="primary" disabled={isRunning || batch.some(l => !l.rows.length)}
              onClick={() => void runBatch(provider)}>{provider === 'hygiene' ? 'Review all lists' : 'Start background checks'}</button>
            {reviewing && <button className="ops-button" onClick={() => abortRef.current?.abort()}>Stop review</button>}
            {reports && <>
              <button className="ops-button" onClick={() => viewReport(reports.combined, 'Combined lists')}>View combined results</button>
              {provider !== 'hygiene' && <button className="ops-button" onClick={() => void runBatch('hygiene')}>Refresh all saved results</button>}
            </>}
          </div>
          <p className="text-sm text-muted-foreground">Shared addresses are checked once. Choose a result below to export it. Background jobs share one checking rate and continue in the queue.</p>
          {batch.map((list, i) => <div key={i} className="flex flex-wrap gap-2 items-center border-t pt-2 text-sm">
            <span className="flex-1 break-all">{list.label}</span>
            {sheets[i].names.length > 0 && !reports && <select className="ops-button" disabled={isRunning}
              aria-label={'Worksheet for ' + sheets[i].file.name} value={list.rows.length ? list.label.slice(sheets[i].file.name.length + 3) : ''}
              onChange={e => void chooseSheet(i, e.target.value)}>
              <option value="" disabled>Choose sheet</option>
              {sheets[i].names.map(name => <option key={name}>{name}</option>)}
            </select>}
            <span>{list.rows.length.toLocaleString()} rows</span>
            {reports ? <button className="ops-button" onClick={() => viewReport(reports.files[i], list.label)}>View results</button>
              : reviewing && <span>{updates[i] ? updates[i].phase + ' ' + updates[i].percent + '%' : 'Waiting'}</span>}
          </div>)}
        </div>}
        {/* Live Progress Bar */}
        {isRunning && progress && (
          <div className="rounded-lg border border-blue-200/80 bg-blue-50/50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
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
                  <span>{progress.phase === 'mailbox' ? 'Stop watching' : 'Cancel'}</span>
                </button>
              </div>
            </div>
            <div className="h-2 w-full rounded-md bg-white overflow-hidden border border-blue-100">
              <div
                className="h-full bg-primary transition-all duration-200"
                style={{ width: `${Math.max(3, progress.percent)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saveMessage && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}
        </div>
      </section>

      {/* Results Dashboard */}
      {summary && (
        <section ref={resultsRef} className="space-y-5 scroll-mt-6">
          {inviteError && <div className="ops-notice" data-tone="warning" role="alert">{inviteError}</div>}
          {invite && <div className="ops-notice" data-tone="info">
            <label>Private confirmation link · Share only with the requesting owner. They must request a code.
              <input className="ops-field mt-2 w-full" value={invite} readOnly onFocus={e => e.target.select()} />
            </label>
          </div>}
          <div className="ops-panel">
            <div className="ops-panel-head">
              <div><h2>{batch.length ? fileName : 'List results'}</h2><p>{summary.counts.total.toLocaleString()} rows · {summary.uniqueDomainsChecked.toLocaleString()} domains · {summary.counts.duplicate.toLocaleString()} duplicates · {formatDuration(summary.durationMs)}</p></div>
              {!batch.length && <button className="ops-button" disabled={isRunning} onClick={() => startValidation(summary.records, fileName || 'Review', false, 'hygiene')}>Refresh saved results</button>}
              {!batch.length && provider !== 'hygiene' && summary.counts.unverified > 0 && <button className="ops-button" onClick={() => startValidation(summary.records.filter(r => r.status === 'unverified'), 'Unverified only', true)}>Retry unverified only</button>}
            </div>
            <p className="ops-body text-sm text-muted-foreground">Domain only means a mail route exists. Only confirmed mailboxes qualify for the clean export.</p>
            <dl className="ops-metrics">
              <div><dt>Confirmed</dt><dd>{summary.counts.deliverable.toLocaleString()}</dd></div>
              <div><dt>Unverified</dt><dd>{summary.counts.unverified.toLocaleString()}</dd></div>
              <div><dt>Risky or role</dt><dd>{(summary.counts.risky + summary.counts.roleAccount).toLocaleString()}</dd></div>
              <div><dt>Undeliverable</dt><dd>{summary.counts.undeliverable.toLocaleString()}</dd></div>
              <div><dt>Suppressed</dt><dd>{summary.counts.suppressed.toLocaleString()}</dd></div>
            </dl>
          </div>
          {summary.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
              {summary.warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Action / Export Bar */}
          <div className="bg-white rounded-lg border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRoleInExport}
                onChange={(e) => setIncludeRoleInExport(e.target.checked)}
                className="rounded border-slate-300 text-[#0A041A] focus:ring-0"
              />
              <span>Include confirmed role accounts (info@, sales@, etc.) in clean export &amp; save</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {summary.counts.unverified > 0 && <button type="button" className="ops-button" onClick={() => {
                const addresses = summary.records.filter(r => r.status === 'unverified').map(r => r.email)
                const url = URL.createObjectURL(new Blob([addresses.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
                const link = document.createElement('a')
                link.href = url
                link.download = 'unverified-review-only.txt'
                link.click()
                URL.revokeObjectURL(url)
              }}>Download unverified TXT</button>}
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary text-primary-foreground text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Clean CSV</span>
              </button>

              <button
                type="button"
                onClick={() => downloadAuditedWorkbook(summary, (fileName || 'leads').replace(/\.[^.]+$/, ''))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Full Audited Excel (.xlsx)</span>
              </button>

              {summary.counts.deliverable <= 5000 && (
                <button
                  type="button"
                  onClick={handleCopyClean}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Clean'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSavingLeads || summary.counts.deliverable === 0}
                onClick={handleSaveToLeads}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary text-white text-xs font-bold hover:bg-blue-600 disabled:opacity-50 cursor-pointer"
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
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      statusFilter === key
                        ? 'bg-primary text-primary-foreground'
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
                  placeholder="Filter by provider, evidence, email or company"
                  className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-200 text-xs focus:outline-none focus:border-[#3382F9]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Evidence</th>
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
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${meta.badge}`}>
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
                        <td className="py-2.5 px-4 font-medium">{evidenceLabel(rec)}
                          <div className="text-muted-foreground">{rec.mailHost}</div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{rec.reason}
                          {rec.evidence && <div>{rec.evidence}</div>}
                          {rec.status === 'unverified' && rec.route === 'mx' &&
                            <button className="ops-link block" onClick={() => createInvite(rec.email)}>Create owner link</button>}
                        </td>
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
    </div>
  )
}
