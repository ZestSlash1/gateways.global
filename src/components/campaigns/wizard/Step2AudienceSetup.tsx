'use client'

import React, { useState, useEffect, useId, useMemo, useRef } from 'react'
import {
  Users,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  PhoneCall,
  Download,
  Trash2,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  Filter,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { parseCsvLeads, type ParsedLeadsResult } from '@/lib/blast-utils'
import { filterSuppressed } from '@/lib/suppression-client'
import type { SuppressedRecipient } from '@/lib/suppression'
import {
  parseAndValidateContacts,
  applyDomainAudit,
  exportCleanedWorkbook,
  type AuditProgress,
  type ParseResult,
  type ContactRecord,
} from '@/lib/csv-importer'
import {
  resolveSendableLeads,
  leadEmailOf,
  clampLeadRange,
  leadRangeEmails,
  ALL_LEADS,
  type LeadRange,
} from '../wizard-helpers'

// With the mailbox check moved to send time, a request only does MX,
// typo-domain and suppression lookups, so it can carry many more rows.
const AUDIT_BATCH_SIZE = 1000

function parseRowNumber(text: string): number | null {
  const n = parseInt(text.replace(/[^\d]/g, ''), 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

function formatRemainingTime(seconds: number | null): string {
  if (seconds === null) return 'Estimating time...'
  if (seconds <= 0) return 'Finishing up...'
  if (seconds < 60) return `~${seconds}s remaining`
  const minutes = Math.floor(seconds / 60)
  const remSec = seconds % 60
  return remSec > 0 ? `~${minutes}m ${remSec}s remaining` : `~${minutes}m remaining`
}

export interface Step2AudienceSetupProps {
  targetSegment: string
  setTargetSegment: (segment: string) => void
  rawCsv: string
  setRawCsv: (csv: string) => void
  /** Which uploaded rows the campaign sends to; sendableEmails only covers these rows. */
  leadRange: LeadRange
  setLeadRange: (range: LeadRange) => void
  parsedData: ParsedLeadsResult
  setParsedData: (data: ParsedLeadsResult) => void
  sendableEmails: string[]
  suppressedRecipients: SuppressedRecipient[]
  setSuppressionResults: (sendable: string[], suppressed: SuppressedRecipient[]) => void
  domain?: string
  validationError?: string
}

export function Step2AudienceSetup({
  targetSegment,
  setTargetSegment,
  rawCsv,
  setRawCsv,
  leadRange,
  setLeadRange,
  parsedData,
  setParsedData,
  sendableEmails,
  suppressedRecipients,
  setSuppressionResults,
  domain = 'gateways.global',
  validationError,
}: Step2AudienceSetupProps) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [isAuditing, setIsAuditing] = useState(false)
  const [auditProgress, setAuditProgress] = useState<AuditProgress | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [auditResult, setAuditResult] = useState<ParseResult | null>(null)
  const [includeRisky, setIncludeRisky] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  // Results for the whole upload; the parent only gets the chosen rows.
  const [checked, setChecked] = useState<{ sendable: string[]; suppressed: SuppressedRecipient[] } | null>(null)
  const fileInputId = useId()
  const includeRiskyRef = useRef(includeRisky)
  includeRiskyRef.current = includeRisky

  const rowsInRange = useMemo(() => leadRangeEmails(parsedData.leads, leadRange), [parsedData.leads, leadRange])
  const clampedRange = clampLeadRange(leadRange, parsedData.leads.length)

  useEffect(() => {
    if (!checked) return
    setSuppressionResults(
      checked.sendable.filter((email) => rowsInRange.has(email.trim().toLowerCase())),
      checked.suppressed.filter((s) => rowsInRange.has(s.email.trim().toLowerCase()))
    )
  }, [checked, rowsInRange, setSuppressionResults])

  // Row inputs keep their own text so a field can be cleared while typing,
  // and follow the range when it changes elsewhere (a new upload resets it).
  const [fromText, setFromText] = useState(String(leadRange.from))
  const [toText, setToText] = useState(leadRange.to === null ? '' : String(leadRange.to))
  const [shownRange, setShownRange] = useState(leadRange)
  if (shownRange.from !== leadRange.from || shownRange.to !== leadRange.to) {
    setShownRange(leadRange)
    setFromText(String(leadRange.from))
    setToText(leadRange.to === null ? '' : String(leadRange.to))
  }

  // Re-run parser and deliverability preflight audit whenever rawCsv changes
  useEffect(() => {
    let isCurrent = true
    async function processLeads() {
      if (!rawCsv || !String(rawCsv).trim()) {
        setParsedData({ headers: [], leads: [], invalidCount: 0 })
        setChecked({ sendable: [], suppressed: [] })
        setAuditResult(null)
        setAuditProgress(null)
        setIsAuditing(false)
        setIsProcessing(false)
        return
      }

      setIsProcessing(true)
      const parsed = parseCsvLeads(rawCsv)
      if (!isCurrent) return
      setParsedData(parsed)

      // Run contact syntax validation
      const localResult = parseAndValidateContacts(rawCsv)
      if (localResult.valid === 0) {
        if (!isCurrent) return
        setAuditResult(localResult)
        setChecked({ sendable: [], suppressed: [] })
        setIsProcessing(false)
        return
      }

      setIsProcessing(false)
      setIsAuditing(true)
      setAuditProgress(null)
      setAuditError(null)

      try {
        // No per-address mailbox check here: the blast worker checks each
        // address with Reacher just before sending it.
        const audited = await applyDomainAudit(
          localResult,
          domain,
          (progress) => {
            if (isCurrent) setAuditProgress(progress)
          },
          AUDIT_BATCH_SIZE,
          { verifyMailboxes: false }
        )

        if (!isCurrent) return
        setAuditResult(audited)

        const resolution = resolveSendableLeads(audited.contacts, includeRiskyRef.current)
        const suppressed = audited.contacts
          .filter((c) => c.status === 'already-suppressed')
          .map((c) => ({ email: c.email, reason: c.bounceReason || 'Suppressed' }))

        setChecked({ sendable: resolution.sendableEmails, suppressed })
      } catch (err) {
        if (!isCurrent) return
        const reason = err instanceof Error ? err.message : 'Deliverability audit failed'
        // Fall back to the suppression check alone if the audit can't finish.
        const fallbackEmails = parsed.leads.map((l) => leadEmailOf(l)).filter(Boolean)
        try {
          const suppressionResult = await filterSuppressed(domain, fallbackEmails)
          if (!isCurrent) return
          setChecked({ sendable: suppressionResult.sendable, suppressed: suppressionResult.suppressed })
          setAuditError(`The MX and typo-domain check didn't finish (${reason}), so only the suppression list was checked.`)
        } catch {
          if (!isCurrent) return
          // Nothing could be checked, so nothing is marked sendable (this
          // used to mark every address sendable).
          setChecked({ sendable: [], suppressed: [] })
          setAuditError('Neither the audit nor the suppression check answered, so no address is marked sendable. Try again.')
        }
      } finally {
        if (isCurrent) setIsAuditing(false)
      }
    }

    processLeads()
    return () => {
      isCurrent = false
    }
  }, [rawCsv, domain, setParsedData])

  const handleToggleRisky = (include: boolean) => {
    setIncludeRisky(include)
    if (!auditResult) return
    const resolution = resolveSendableLeads(auditResult.contacts, include)
    const suppressed = auditResult.contacts
      .filter((c) => c.status === 'already-suppressed')
      .map((c) => ({ email: c.email, reason: c.bounceReason || 'Suppressed' }))
    setChecked({ sendable: resolution.sendableEmails, suppressed })
  }

  const totalRows = parsedData.leads.length
  const applyRange = (range: LeadRange) => {
    setLeadRange(range)
    setFromText(String(range.from))
    setToText(range.to === null ? '' : String(range.to))
  }
  const isAllRows = clampedRange.from === 1 && clampedRange.to === totalRows

  const contactsMap = useMemo(() => {
    if (!auditResult) return new Map<string, ContactRecord>()
    return new Map(auditResult.contacts.map((c) => [c.email.toLowerCase(), c]))
  }, [auditResult])

  const EXCEL_EXTENSIONS = /\.(xlsx|xls)$/i

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadError(null)
    const reader = new FileReader()

    if (EXCEL_EXTENSIONS.test(file.name)) {
      // Excel files are binary (zip), not text - parse the workbook and
      // convert the first sheet to CSV text so the rest of this component
      // (which works on a rawCsv string) doesn't need to change.
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer
          const workbook = XLSX.read(buffer, { type: 'array' })
          const firstSheetName = workbook.SheetNames[0]
          if (!firstSheetName) {
            setUploadError('No sheets found in this workbook')
            return
          }
          const csvText = XLSX.utils.sheet_to_csv(workbook.Sheets[firstSheetName])
          setRawCsv(csvText)
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Failed to read Excel file')
        }
      }
      reader.onerror = () => setUploadError('Failed to read file')
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = (evt) => {
        const text = evt.target?.result as string
        if (text) setRawCsv(text)
      }
      reader.onerror = () => setUploadError('Failed to read file')
      reader.readAsText(file)
    }
  }

  const totalUploaded = parsedData.leads.length
  // Exactly the list the launch sends to.
  const validSendable = sendableEmails.length

  return (
    <div className="space-y-8">
      {/* Step Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-[#3382F9]/10 text-[#3382F9] border border-[#3382F9]/20">
            Step 2 of 4
          </span>
          <span className="text-xs text-slate-400 font-medium">Audience & Data Hygiene</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 mt-2">
          Configure Audience & Leads Fleet
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl">
          Select your target segment and upload your recipient contact list. All contacts are screened
          against the <strong className="text-slate-800">{domain}</strong> suppression and bounce registry.
        </p>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 2. CSV Upload & Lead List Management */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Upload Leads CSV</h3>
            <p className="text-xs text-slate-500">
              Columns like <code className="text-slate-800 font-mono">email</code>, <code className="text-slate-800 font-mono">firstName</code>, and <code className="text-slate-800 font-mono">company</code> are automatically mapped.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {auditResult && auditResult.contacts.length > 0 && (
              <button
                type="button"
                onClick={() => exportCleanedWorkbook(auditResult.contacts, 'cleaned-campaign-leads.xlsx')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Download cleaned Excel workbook with verification statuses"
              >
                <Download className="w-3.5 h-3.5 text-[#3382F9]" />
                <span>Download Cleaned Excel</span>
              </button>
            )}
            {rawCsv && (
              <button
                type="button"
                onClick={() => {
                  setRawCsv('')
                  setAuditResult(null)
                  setAuditProgress(null)
                }}
                className="px-3 py-1.5 rounded-xl hover:bg-rose-50 text-xs font-bold text-slate-500 hover:text-danger-strong transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Upload Dropzone */}
        <label
          htmlFor={fileInputId}
          className="p-6 rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#3382F9] bg-slate-50/50 hover:bg-blue-50/30 transition-all text-center flex flex-col items-center justify-center cursor-pointer group"
        >
          <input
            id={fileInputId}
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            onChange={handleFileUpload}
            className="hidden"
          />
          <FileSpreadsheet className="w-8 h-8 text-slate-400 group-hover:text-[#3382F9] mb-2 transition-colors" />
          <span className="text-xs font-bold text-slate-800">
            Click to upload recipient CSV or Excel file
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5">
            Or paste raw CSV text directly into the textarea below
          </span>
        </label>

        {uploadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Couldn&apos;t read this file: {uploadError}</span>
          </div>
        )}

        {/* Raw CSV Textarea */}
        <textarea
          rows={3}
          value={rawCsv}
          onChange={(e) => setRawCsv(e.target.value)}
          placeholder={`email,firstName,company\nalex@acme.io,Alex,Acme Corp`}
          className="w-full p-3 rounded-2xl text-xs font-mono border border-slate-200 focus:outline-none focus:border-[#3382F9] resize-y"
        />

        {/* Verification Progress Bar & Dynamic ETA */}
        {isAuditing && (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-blue-50/40 border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#3382F9]" />
                {auditProgress && auditProgress.total > 0
                  ? `Checking leads (${auditProgress.completed.toLocaleString()} of ${auditProgress.total.toLocaleString()})`
                  : 'Starting checks...'}
              </span>
              <div className="flex items-center gap-1.5 font-mono text-xs">
                <span className="font-bold text-[#3382F9]">
                  {auditProgress ? `${auditProgress.percent}%` : '0%'}
                </span>
                {auditProgress && (
                  <span className="text-slate-400 font-sans font-normal text-[11px]">
                    • {formatRemainingTime(auditProgress.estimatedSecondsRemaining)}
                  </span>
                )}
              </div>
            </div>

            {/* Progress Bar Track & Fill */}
            <div
              className="w-full bg-slate-200/80 rounded-full h-2.5 overflow-hidden shadow-inner"
              role="progressbar"
              aria-valuenow={auditProgress?.percent ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Email verification progress"
            >
              <div
                className="bg-gradient-to-r from-[#3382F9] to-[#2E8B57] h-2.5 rounded-full transition-all duration-300 ease-out"
                style={{
                  width: `${auditProgress ? Math.max(2, auditProgress.percent) : 2}%`,
                }}
              />
            </div>

            <div className="flex justify-between items-center text-[11px] text-slate-500 font-medium">
              <span>Checking syntax, mail servers (MX) and the suppression list</span>
              <span>Mailboxes are checked just before each send</span>
            </div>
          </div>
        )}

        {auditError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{auditError}</span>
          </div>
        )}

        {/* Row range: send one slice of a big list now, another later */}
        {totalRows > 0 && (
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex items-end gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-slate-600">From row</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={fromText}
                    onChange={(e) => {
                      setFromText(e.target.value)
                      const n = parseRowNumber(e.target.value)
                      if (n) setLeadRange({ ...leadRange, from: n })
                    }}
                    onBlur={() => setFromText(String(clampedRange.from))}
                    className="w-28 px-3 py-1.5 rounded-xl text-xs font-mono border border-slate-200 bg-white focus:outline-none focus:border-[#3382F9]"
                    aria-label="First row to send to"
                  />
                </label>
                <span className="pb-2 text-xs text-slate-400">to</span>
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-slate-600">To row</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={toText}
                    placeholder={String(totalRows)}
                    onChange={(e) => {
                      setToText(e.target.value)
                      const n = parseRowNumber(e.target.value)
                      if (n) setLeadRange({ ...leadRange, to: n })
                      else if (!e.target.value.trim()) setLeadRange({ ...leadRange, to: null })
                    }}
                    onBlur={() => setToText(leadRange.to === null ? '' : String(clampedRange.to))}
                    className="w-28 px-3 py-1.5 rounded-xl text-xs font-mono border border-slate-200 bg-white focus:outline-none focus:border-[#3382F9]"
                    aria-label="Last row to send to"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'All rows', range: ALL_LEADS },
                  { label: '1–1,000', range: { from: 1, to: 1000 } },
                  { label: '1–2,000', range: { from: 1, to: 2000 } },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyRange(preset.range)}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {isAllRows
                ? `Sending to all ${totalRows.toLocaleString()} rows.`
                : `Rows ${clampedRange.from.toLocaleString()}–${clampedRange.to.toLocaleString()} (${(clampedRange.to - clampedRange.from + 1).toLocaleString()} of ${totalRows.toLocaleString()} rows).`}{' '}
              Row numbers match the # column below.
              {!isAuditing && checked ? ` ${sendableEmails.length.toLocaleString()} of them pass the checks.` : ''}
            </p>
          </div>
        )}

        {/* Risky Override Checkbox */}
        {auditResult && auditResult.risky > 0 && !isAuditing && (
          <label className="flex items-center gap-2.5 text-xs text-slate-700 bg-amber-50/70 border border-amber-200/80 p-3 rounded-2xl cursor-pointer">
            <input
              type="checkbox"
              checked={includeRisky}
              onChange={(e) => handleToggleRisky(e.target.checked)}
              className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9] w-4 h-4"
            />
            <span>
              Include <strong>{auditResult.risky.toLocaleString()}</strong> risky / catch-all domain contacts in this campaign (unverified inboxes may have higher bounce risk).
            </span>
          </label>
        )}

        {/* 3. Lead Preview Table */}
        {totalUploaded > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <div className="flex items-center gap-2">
                <span>Parsed Leads ({totalUploaded.toLocaleString()})</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {validSendable.toLocaleString()} sendable
                </span>
                {suppressedRecipients.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-50 text-rose-700 border border-rose-200">
                    {suppressedRecipients.length.toLocaleString()} suppressed
                  </span>
                )}
                {auditResult && auditResult.undeliverable > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-50 text-rose-700 border border-rose-200">
                    {auditResult.undeliverable.toLocaleString()} undeliverable
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 font-normal">
                {`Showing rows ${clampedRange.from.toLocaleString()}–${Math.min(clampedRange.from + 4, clampedRange.to).toLocaleString()}`}
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">First Name</th>
                    <th className="p-3">Company</th>
                    <th className="p-3">Deliverability Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {parsedData.leads.slice(clampedRange.from - 1, Math.min(clampedRange.from + 4, clampedRange.to)).map((lead, i) => {
                    const rowNumber = clampedRange.from + i
                    const email = leadEmailOf(lead) || 'unknown'
                    const cleanEmail = email.toLowerCase().trim()
                    const isSuppressed = suppressedRecipients.some(
                      (s) => s.email.toLowerCase() === cleanEmail
                    )
                    const contact = contactsMap.get(cleanEmail)

                    return (
                      <tr key={rowNumber} className="hover:bg-slate-50/70">
                        <td className="p-3 text-slate-400 font-mono text-[11px]">{rowNumber}</td>
                        <td className="p-3 font-semibold text-slate-800">{email}</td>
                        <td className="p-3 text-slate-600">{lead.firstName || '-'}</td>
                        <td className="p-3 text-slate-600">{lead.company || '-'}</td>
                        <td className="p-3">
                          {isSuppressed ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                              Suppressed
                            </span>
                          ) : contact?.status === 'undeliverable' ? (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full"
                              title={contact.bounceReason || 'Mailbox invalid'}
                            >
                              Undeliverable ({contact.bounceReason || '550'})
                            </span>
                          ) : contact?.status === 'risky' ? (
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                includeRisky ? 'text-amber-800 bg-amber-100' : 'text-amber-700 bg-amber-50'
                              }`}
                              title={contact.bounceReason || 'Catch-all domain'}
                            >
                              {includeRisky ? 'Included (Risky Catch-all)' : 'Risky (Catch-all)'}
                            </span>
                          ) : contact?.status === 'no-mail-server' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                              No Mail Server
                            </span>
                          ) : contact?.status === 'likely-typo-domain' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
                              Typo Domain
                            </span>
                          ) : contact?.status === 'deliverable' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              Will send (mailbox verified)
                            </span>
                          ) : isAuditing ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                              <Loader2 className="w-2.5 h-2.5 animate-spin" /> Verifying...
                            </span>
                          ) : (
                            contact?.status === 'valid' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                                Will send (mailbox checked at send time)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                                Not sent: {contact?.status || 'not checked'}
                              </span>
                            )
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 4. Estimated Reach & Hygiene Summary Widget */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-5 rounded-3xl bg-[#0A041A] text-white border border-indigo-950/60 shadow-xl">
        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Total Uploaded</span>
          <div className="text-2xl font-extrabold">{totalUploaded.toLocaleString()}</div>
          <span className="text-[10px] text-slate-400">Raw contacts parsed</span>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Will be sent</span>
          <div className="text-2xl font-extrabold text-[#6DC786]">{validSendable.toLocaleString()}</div>
          <span className="text-[10px] text-slate-400">
            {auditResult?.reacherActive
              ? 'Mailbox verified, not suppressed'
              : 'Syntax, MX and suppression checked; mailbox checked at send time'}
          </span>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Risky / Catch-All</span>
          <div className="text-2xl font-extrabold text-[#F59E0B]">
            {auditResult ? auditResult.risky.toLocaleString() : '0'}
          </div>
          <span className="text-[10px] text-slate-400">
            {includeRisky ? 'Included in blast' : 'Excluded by default'}
          </span>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Excluded</span>
          <div className="text-2xl font-extrabold text-rose-400">
            {auditResult
              ? (
                  auditResult.undeliverable +
                  auditResult.noMailServer +
                  auditResult.invalidSyntax +
                  suppressedRecipients.length
                ).toLocaleString()
              : suppressedRecipients.length.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400">Undeliverable, no mail server, bad syntax or suppressed</span>
        </div>
      </div>
    </div>
  )
}
