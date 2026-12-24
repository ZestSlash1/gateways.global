'use client'

import React, { useState, useRef } from 'react'
import {
  X,
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Users,
  ArrowRight,
  AlertTriangle,
  Ban,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Loader2,
  Download,
  ShieldCheck,
} from 'lucide-react'
import {
  parseContactsFile,
  applyDomainAudit,
  exportCleanedWorkbook,
  ParseResult,
  ContactStatus,
  AuditProgress,
} from '@/lib/csv-importer'
import { useModalA11y } from '@/components/ui/modal-trap'
import { useLeadsStore, type Lead } from '@/lib/leads-store'

// Same audit as the campaign wizard and Mission drawer: MX, typo-domain and
// suppression only. The per-address Reacher check runs at send time
// (send-time-verify.ts); running it here probed every row at under 2/s and
// spun up a headless Chromium per Outlook/Yahoo address, stalling a 1k list
// at 0% for minutes. 250-row batches keep the progress bar moving.
const AUDIT_BATCH_SIZE = 250

function formatRemainingTime(seconds: number | null): string {
  if (seconds === null) return 'Estimating time...'
  if (seconds <= 0) return 'Finishing up...'
  if (seconds < 60) return `~${seconds}s remaining`
  const minutes = Math.floor(seconds / 60)
  const remSec = seconds % 60
  return remSec > 0 ? `~${minutes}m ${remSec}s remaining` : `~${minutes}m remaining`
}

interface CsvUploadModalProps {
  isOpen: boolean
  onClose: () => void
  /** Called after the contacts were saved to the leads table. */
  onImportComplete?: (summary: { inserted: number; skipped: number }) => void
}

const OVERRIDABLE_STATUSES: ReadonlySet<ContactStatus> = new Set([
  'likely-typo-domain',
  'already-suppressed',
  'risky',
  'unverifiable',
])

export function CsvUploadModal({
  isOpen,
  onClose,
  onImportComplete,
}: CsvUploadModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [parseResult, setParseResult] = useState<ParseResult | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isAuditing, setIsAuditing] = useState(false)
  const [auditProgress, setAuditProgress] = useState<AuditProgress | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [isSuccess, setIsSuccess] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const addLeads = useLeadsStore((state) => state.addLeads)
  const [parseError, setParseError] = useState<string | null>(null)
  const [overriddenIncludes, setOverriddenIncludes] = useState<Set<string>>(new Set())
  const [expandedCategory, setExpandedCategory] = useState<ContactStatus | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  const handleClose = () => {
    setFile(null)
    setParseResult(null)
    setIsProcessing(false)
    setIsAuditing(false)
    setAuditProgress(null)
    setAuditError(null)
    setIsSuccess(false)
    setImportMessage(null)
    setImportError(null)
    setParseError(null)
    setOverriddenIncludes(new Set())
    setExpandedCategory(null)
    onClose()
  }

  useModalA11y({
    isOpen,
    containerRef: modalRef,
    onDismiss: handleClose,
  })

  if (!isOpen) return null

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    // Reset first so choosing the same file again still fires a change event.
    e.target.value = ''
    if (!selectedFile) return
    processFile(selectedFile)
  }

  const processFile = (selectedFile: File) => {
    setFile(selectedFile)
    setIsProcessing(true)
    setParseError(null)
    setAuditError(null)
    setAuditProgress(null)
    setOverriddenIncludes(new Set())

    parseContactsFile(selectedFile)
      .then(async (localResult) => {
        setParseResult(localResult)
        setIsProcessing(false)

        if (localResult.valid === 0) {
          logPreflightAudit(selectedFile.name, localResult)
          return
        }

        setIsAuditing(true)
        try {
          const audited = await applyDomainAudit(
            localResult,
            'gateways.global',
            (progress) => {
              setAuditProgress(progress)
            },
            AUDIT_BATCH_SIZE,
            { verifyMailboxes: false }
          )
          setParseResult(audited)
          logPreflightAudit(selectedFile.name, audited)
        } catch (err) {
          // Domain audit failing shouldn't block import entirely - the local
          // syntax/duplicate classification already happened. Surface the
          // failure and let the user proceed on local-only results.
          setAuditError(
            err instanceof Error ? err.message : 'Domain audit could not be completed'
          )
          logPreflightAudit(selectedFile.name, localResult)
        } finally {
          setIsAuditing(false)
        }
      })
      .catch((err) => {
        setParseError(err instanceof Error ? err.message : 'Failed to parse file')
        setParseResult(null)
        setIsProcessing(false)
      })
  }

  /**
   * Fire-and-forget: a logging failure must never block the import flow.
   * Errors are swallowed here deliberately (the endpoint itself is also
   * non-fatal server-side) - see src/app/api/leads/preflight-audit-log/route.ts.
   */
  const logPreflightAudit = (filename: string, result: ParseResult) => {
    fetch('/api/leads/preflight-audit-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename,
        counts: {
          total: result.total,
          valid: result.valid,
          invalidSyntax: result.invalidSyntax,
          duplicates: result.duplicates,
          likelyTypoDomain: result.likelyTypoDomain,
          noMailServer: result.noMailServer,
          alreadySuppressed: result.alreadySuppressed,
        },
      }),
    }).catch(() => {})
  }

  const toggleOverride = (contactId: string) => {
    setOverriddenIncludes((prev) => {
      const next = new Set(prev)
      if (next.has(contactId)) next.delete(contactId)
      else next.add(contactId)
      return next
    })
  }

  const isContactImportable = (c: { id: string; status: ContactStatus }) => {
    if (overriddenIncludes.has(c.id)) return true
    if (parseResult?.reacherActive) {
      return c.status === 'deliverable'
    }
    return c.status === 'valid' || c.status === 'deliverable'
  }

  const importableCount = parseResult
    ? parseResult.contacts.filter(isContactImportable).length
    : 0

  // Saves the importable rows to the leads table here, for every page that
  // opens this modal. (The dashboard's "Import Contacts" passed no handler,
  // so it showed "imported successfully" and saved nothing.)
  const handleConfirmImport = async () => {
    if (!parseResult) return
    setIsImporting(true)
    setImportError(null)
    const stamp = Date.now()
    const leads: Lead[] = parseResult.contacts.filter(isContactImportable).map((c, idx) => ({
      id: `lead-import-${stamp}-${idx}`,
      email: c.email,
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      // Only what the file provided -- no invented company, phone or score.
      company: c.company || '',
      phone: c.phone || '',
      status: 'active',
      tags: ['Imported'],
      score: 0,
      lastActivity: '',
      customFields: {
        source: file?.name ? `CSV: ${file.name}` : 'CSV Upload',
        // What the pre-import check actually established for this address.
        verification: parseResult.reacherActive ? c.status : `syntax/MX only (${c.status})`,
      },
    }))
    try {
      const summary = await addLeads(leads)
      setIsSuccess(true)
      setImportMessage(
        `Saved ${summary.inserted.toLocaleString()} new contact${summary.inserted === 1 ? '' : 's'}.` +
          (summary.skipped > 0
            ? ` ${summary.skipped.toLocaleString()} were already in your list and were left unchanged.`
            : '')
      )
      onImportComplete?.(summary)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsImporting(false)
    }
  }



  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-modal-title"
        tabIndex={-1}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 sm:space-y-5 relative outline-none"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close bulk contact importer"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Title */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3382F9]" />
            <h2 id="csv-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              Bulk Contact &amp; List Importer
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Upload CSV, Excel, TSV, or TXT lists — automatic column mapping, plus a preflight
            check for bad syntax, duplicates, typo&apos;d domains, dead mail servers, and
            already-suppressed addresses before anything gets imported.
          </p>
        </div>

        {/* Drag & Drop Box */}
        {!file && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-200 hover:border-[#3382F9] rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center gap-3 cursor-pointer bg-slate-50/50 hover:bg-[#EBF3FE]/30 transition-all duration-200 group"
          >
            <div className="w-12 h-12 rounded-2xl bg-white shadow-sm border border-slate-200/60 flex items-center justify-center text-[#3382F9] group-hover:scale-105 transition-transform">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-slate-800">
                Click to browse or drag and drop file
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Supports .CSV, .XLSX, .TSV, .TXT
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.tsv,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        )}

        {/* Parse Error */}
        {file && parseError && (
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="w-6 h-6 text-danger shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate max-w-[180px] sm:max-w-[240px]">
                  {file.name}
                </div>
                <div className="text-[10px] text-danger-strong">Couldn&apos;t read this file: {parseError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null)
                setParseError(null)
              }}
              className="text-xs font-semibold text-danger-strong hover:underline shrink-0 ml-2"
            >
              Change
            </button>
          </div>
        )}

        {/* Parsing / Verification Result Summary */}
        {file && parseResult && (
          <div className="space-y-4">
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-6 h-6 text-[#3382F9] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate max-w-[180px] sm:max-w-[240px]">
                    {file.name}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {(file.size / 1024).toFixed(1)} KB • {parseResult.total} rows parsed
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFile(null)
                  setParseResult(null)
                }}
                className="text-xs font-semibold text-danger-strong hover:underline shrink-0 ml-2"
              >
                Change
              </button>
            </div>

            {/* Hygiene Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-[#E8F8EE] border border-[#6DC786]/20">
                <div className="text-base sm:text-lg font-bold text-success-strong">
                  {parseResult.reacherActive
                    ? parseResult.deliverable.toLocaleString()
                    : parseResult.valid.toLocaleString()}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  {parseResult.reacherActive ? 'Deliverable (mailbox exists)' : 'Well-formed (mailbox not checked)'}
                </div>
              </div>

              {parseResult.reacherActive ? (
                <div className="p-3 rounded-xl bg-[#FEF4E6] border border-[#F79009]/20">
                  <div className="text-base sm:text-lg font-bold text-warning-strong">
                    {parseResult.risky}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600">
                    Risky / Catch-All
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#FFE4E6] border border-[#F43F5E]/20">
                  <div className="text-base sm:text-lg font-bold text-danger-strong">
                    {parseResult.invalidSyntax}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600">
                    Invalid Syntax
                  </div>
                </div>
              )}

              {parseResult.reacherActive ? (
                <div className="p-3 rounded-xl bg-[#FFE4E6] border border-[#F43F5E]/20">
                  <div className="text-base sm:text-lg font-bold text-danger-strong">
                    {parseResult.undeliverable + parseResult.noMailServer + parseResult.invalidSyntax}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600">
                    Undeliverable (Bounces)
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#FEF4E6] border border-[#F79009]/20">
                  <div className="text-base sm:text-lg font-bold text-warning-strong">
                    {parseResult.duplicates}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600">
                    Duplicates Stripped
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#FEF4E6] border border-[#F79009]/20">
                <div className="text-base sm:text-lg font-bold text-warning-strong flex items-center justify-center gap-1">
                  {isAuditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : parseResult.likelyTypoDomain}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  Likely Typo Domain
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FFE4E6] border border-[#F43F5E]/20">
                <div className="text-base sm:text-lg font-bold text-danger-strong flex items-center justify-center gap-1">
                  {isAuditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : parseResult.noMailServer}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  No Mail Server
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FFE4E6] border border-[#F43F5E]/20">
                <div className="text-base sm:text-lg font-bold text-danger-strong flex items-center justify-center gap-1">
                  {isAuditing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : parseResult.alreadySuppressed}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  Already Suppressed
                </div>
              </div>
            </div>

            {isAuditing && (
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-slate-50 to-blue-50/30 border border-slate-200/80 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3382F9]" />
                    {auditProgress && auditProgress.total > 0
                      ? `Verifying inboxes (${auditProgress.completed.toLocaleString()} of ${auditProgress.total.toLocaleString()})`
                      : 'Connecting to verification engine...'}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="font-bold text-[#3382F9]">
                      {auditProgress ? `${auditProgress.percent}%` : '0%'}
                    </span>
                    {auditProgress && (
                      <span className="text-slate-400 font-sans font-normal text-[10px]">
                        • {formatRemainingTime(auditProgress.estimatedSecondsRemaining)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress Bar Track & Fill */}
                <div
                  className="w-full bg-slate-200/80 rounded-full h-2 overflow-hidden shadow-inner"
                  role="progressbar"
                  aria-valuenow={auditProgress?.percent ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Email verification audit progress"
                >
                  <div
                    className="bg-gradient-to-r from-[#3382F9] to-[#2E8B57] h-2 rounded-full transition-all duration-300 ease-out"
                    style={{
                      width: `${auditProgress ? Math.max(3, auditProgress.percent) : 3}%`,
                    }}
                  />
                </div>

                <div className="flex justify-between items-center text-[10px] text-slate-400 font-medium">
                  <span>Checking syntax, MX records and suppression{parseResult?.reacherActive ? ', plus a mailbox ping (Reacher)' : ''}</span>
                  <span>Batch verification</span>
                </div>
              </div>
            )}

            {auditError && (
              <div className="p-2.5 rounded-xl bg-warning-subtle border border-warning/30 flex items-center gap-2 text-[11px] text-warning-strong">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Domain audit couldn&apos;t complete ({auditError}) — showing syntax/duplicate results only.</span>
              </div>
            )}

            {/* Flagged Row Inspection */}
            {!isAuditing &&
              (['risky', 'undeliverable', 'likely-typo-domain', 'no-mail-server', 'already-suppressed'] as ContactStatus[]).map(
                (status) => {
                  const rows = parseResult.contacts.filter((c) => c.status === status)
                  if (rows.length === 0) return null

                  const isExpanded = expandedCategory === status
                  const meta =
                    status === 'risky'
                      ? { label: 'Risky / Catch-all domain', Icon: AlertTriangle, overridable: true }
                      : status === 'undeliverable'
                      ? { label: 'Undeliverable (Dead mailbox)', Icon: Ban, overridable: false }
                      : status === 'likely-typo-domain'
                      ? { label: 'Likely typo domain', Icon: AlertTriangle, overridable: true }
                      : status === 'no-mail-server'
                      ? { label: 'No mail server found', Icon: Ban, overridable: false }
                      : { label: 'Already suppressed', Icon: ShieldAlert, overridable: true }

                  return (
                    <div key={status} className="border border-slate-200/80 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setExpandedCategory(isExpanded ? null : status)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-700">
                          <meta.Icon className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {meta.label} ({rows.length})
                          </span>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="max-h-32 overflow-y-auto divide-y divide-slate-100">
                          {rows.map((c) => (
                            <div
                              key={c.id}
                              className="px-3 py-1.5 flex items-center justify-between text-[11px] gap-2"
                            >
                              <span className="text-slate-700 truncate">
                                {c.email}
                                {c.bounceReason && (
                                  <span className="text-slate-400"> ({c.bounceReason})</span>
                                )}
                                {!c.bounceReason && c.typoOf && (
                                  <span className="text-slate-400"> (typo of {c.typoOf})</span>
                                )}
                              </span>
                              {meta.overridable && (
                                <label className="flex items-center gap-1.5 shrink-0 cursor-pointer text-slate-500">
                                  <input
                                    type="checkbox"
                                    checked={overriddenIncludes.has(c.id)}
                                    onChange={() => toggleOverride(c.id)}
                                    className="cursor-pointer"
                                  />
                                  Include anyway
                                </label>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                }
              )}

            {/* Preview Sample List */}
            <div>
              <span className="text-[11px] font-bold text-slate-700 block mb-1">
                Preview Sample (First 3 Valid Records):
              </span>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {parseResult.contacts
                  .filter((c) => c.status === 'deliverable' || c.status === 'valid')
                  .slice(0, 3)
                  .map((c) => (
                    <div
                      key={c.id}
                      className="p-2 rounded-lg bg-slate-50 text-[11px] flex items-center justify-between border border-slate-100"
                    >
                      <span className="font-medium text-slate-800 truncate mr-2">{c.email}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-success-subtle text-success-strong shrink-0">
                        {c.status === 'deliverable' ? 'Mailbox verified' : 'Syntax + MX OK'}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* Success Alert */}
        {isSuccess && importMessage && (
          <div className="p-3 rounded-xl bg-success-subtle border border-success/30 flex items-center gap-2 text-xs font-bold text-success-strong">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{importMessage}</span>
          </div>
        )}
        {importError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {importError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div>
            {file && parseResult && parseResult.contacts.length > 0 && (
              <button
                type="button"
                disabled={isAuditing}
                onClick={() => exportCleanedWorkbook(parseResult.contacts, file.name)}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                title="Download verified and cleaned spreadsheet with bounce-risk reasons"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Download Cleaned Excel</span>
              </button>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100 transition-colors text-center cursor-pointer"
            >
              {isSuccess ? 'Close' : 'Cancel'}
            </button>

            {file && parseResult && (
              <button
                type="button"
                disabled={importableCount === 0 || isSuccess || isAuditing || isImporting}
                onClick={handleConfirmImport}
                className="w-full sm:w-auto dispatch-pill-dark px-5 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <span>{isImporting ? 'Saving…' : `Confirm & Import (${importableCount})`}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

