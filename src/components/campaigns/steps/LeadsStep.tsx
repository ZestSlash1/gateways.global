'use client'

import React, { useState, useRef, useCallback, useEffect } from 'react'
import { parseCsvLeads, type ParsedLeadsResult } from '@/lib/blast-utils'
import { filterSuppressed } from '@/lib/suppression-client'
import type { SuppressedRecipient } from '@/lib/suppression'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Users,
  Sparkles,
  FileText,
  Trash2,
  ShieldAlert,
  Download,
  Info,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

interface LeadsStepProps {
  campaignName: string
  setCampaignName: (name: string) => void
  rawCsv: string
  setRawCsv: (csv: string) => void
  parsedData: ParsedLeadsResult
  setParsedData: (data: ParsedLeadsResult) => void
  sendableEmails: string[]
  suppressedRecipients: SuppressedRecipient[]
  setSuppressionResults: (sendable: string[], suppressed: SuppressedRecipient[]) => void
  validationError?: string
}

const DEMO_CSV = `firstName,lastName,email,company,title
Alex,Mercer,alex.m@vanguardtech.co,Vanguard Tech,VP Engineering
Elena,Rostova,elena@hypergrowth.io,HyperGrowth,Head of Growth
Marcus,Vance,marcus.v@acmecorp.io,Acme Corp,Director of Outbound
Sarah,Jenkins,sarah.j@finscale.org,FinScale,Chief Revenue Officer
Liam,Chen,liam.c@cloudpeak.dev,CloudPeak,Outreach Lead
Dave,Kowalski,dave.k@stellarscale.net,StellarScale,Founder & CEO`

export function LeadsStep({
  campaignName,
  setCampaignName,
  rawCsv,
  setRawCsv,
  parsedData,
  setParsedData,
  sendableEmails,
  suppressedRecipients,
  setSuppressionResults,
  validationError,
}: LeadsStepProps) {
  const { domain } = useCampaignStore()
  const activeDomain = domain || 'gateways.global'

  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload')
  const [isDragging, setIsDragging] = useState(false)
  const [isFiltering, setIsFiltering] = useState(false)
  const [isExcludedModalOpen, setIsExcludedModalOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const runSuppressionFilter = useCallback(
    async (emails: string[]) => {
      if (emails.length === 0) {
        setSuppressionResults([], [])
        return
      }
      setIsFiltering(true)
      try {
        const result = await filterSuppressed(activeDomain, emails)
        setSuppressionResults(result.sendable, result.suppressed)
      } catch (err) {
        console.error('Error filtering suppressed emails:', err)
        setSuppressionResults(emails, [])
      } finally {
        setIsFiltering(false)
      }
    },
    [activeDomain, setSuppressionResults]
  )

  const handleProcessCsv = useCallback(
    async (content: string) => {
      setRawCsv(content)
      const result = parseCsvLeads(content)
      setParsedData(result)
      const emails = result.leads.map((l) => l.email).filter(Boolean)
      await runSuppressionFilter(emails)
    },
    [setRawCsv, setParsedData, runSuppressionFilter]
  )

  useEffect(() => {
    if (parsedData.leads.length > 0 && sendableEmails.length === 0 && suppressedRecipients.length === 0) {
      const emails = parsedData.leads.map((l) => l.email).filter(Boolean)
      runSuppressionFilter(emails)
    }
  }, [parsedData.leads, sendableEmails.length, suppressedRecipients.length, runSuppressionFilter])

  const handleFileDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragging(false)

      const files = e.dataTransfer.files
      if (files && files.length > 0) {
        const file = files[0]
        const reader = new FileReader()
        reader.onload = (event) => {
          const content = event.target?.result as string
          if (content) {
            handleProcessCsv(content)
          }
        }
        reader.readAsText(file)
      }
    },
    [handleProcessCsv]
  )

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files
      if (files && files.length > 0) {
        const file = files[0]
        const reader = new FileReader()
        reader.onload = (event) => {
          const content = event.target?.result as string
          if (content) {
            handleProcessCsv(content)
          }
        }
        reader.readAsText(file)
      }
    },
    [handleProcessCsv]
  )

  const handleLoadDemo = () => {
    handleProcessCsv(DEMO_CSV)
    if (!campaignName) {
      setCampaignName('Q3 SaaS Scale Outreach')
    }
  }

  const handleClear = () => {
    setRawCsv('')
    setParsedData({ headers: [], leads: [], invalidCount: 0 })
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const totalUploaded = parsedData.leads.length
  const totalExcluded = suppressedRecipients.length
  const totalEligible =
    sendableEmails.length > 0 ? sendableEmails.length : Math.max(0, totalUploaded - totalExcluded)

  const reasonBreakdown = suppressedRecipients.reduce((acc, curr) => {
    acc[curr.reason] = (acc[curr.reason] || 0) + 1
    return acc
  }, {} as Record<string, number>)

  const reasonSummaryText = Object.entries(reasonBreakdown)
    .map(([r, count]) => `${count} ${r.replace('_', ' ')}`)
    .join(', ')

  const handleExportExcluded = () => {
    if (suppressedRecipients.length === 0) return
    const csvRows = ['email,reason,domain']
    for (const s of suppressedRecipients) {
      csvRows.push(`"${s.email.replace(/"/g, '""')}","${s.reason}","${activeDomain}"`)
    }
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `excluded_suppressed_${activeDomain}_${Date.now()}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const totalLeadsCount = parsedData.leads.length + parsedData.invalidCount
  const validLeadsCount = parsedData.leads.length
  const previewRows = parsedData.leads.slice(0, 5)

  return (
    <div className="space-y-6">
      {/* Campaign Name Field */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
          Campaign Name <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <input
            type="text"
            value={campaignName}
            onChange={(e) => setCampaignName(e.target.value)}
            placeholder="e.g. Q3 High-Growth Tech Outbound Blast"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white/80 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
          />
        </div>
      </div>

      {/* Real-time Breakdown Banner */}
      {totalUploaded > 0 && (
        <div
          data-testid="suppression-breakdown-banner"
          className={`p-4 rounded-2xl border transition-all ${
            totalExcluded > 0
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-900'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  totalExcluded > 0
                    ? 'bg-amber-500/20 text-amber-700'
                    : 'bg-emerald-500/20 text-emerald-700'
                }`}
              >
                {totalExcluded > 0 ? (
                  <ShieldAlert className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-0.5">
                <div className="text-sm font-bold tracking-tight">
                  {totalUploaded} uploaded → {totalExcluded} excluded{' '}
                  {totalExcluded > 0 && reasonSummaryText ? `(${reasonSummaryText}) ` : ''}→{' '}
                  <span className="text-indigo-600 font-extrabold">{totalEligible} eligible</span>
                </div>
                <p className="text-xs opacity-80">
                  {totalExcluded > 0
                    ? `Suppressed contacts on ${activeDomain} are quarantined and will not consume ramp quota.`
                    : `100% of parsed contacts are clean with no active suppressions on ${activeDomain}.`}
                </p>
              </div>
            </div>

            {totalExcluded > 0 && (
              <button
                type="button"
                onClick={() => setIsExcludedModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white text-xs font-semibold text-slate-800 shadow-xs border border-slate-200/80 transition-all flex items-center gap-1.5 shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Info className="w-3.5 h-3.5 text-amber-600" />
                <span>Inspect Excluded ({totalExcluded})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Input Mode Switcher & Quick Demo */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/60 text-xs">
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                inputMode === 'upload'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('paste')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                inputMode === 'paste'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Paste Text / CSV</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200/60 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-indigo-500" />
              <span>Load Demo Leads</span>
            </button>

            {rawCsv && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                title="Clear leads data"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Upload Mode: Drag and Drop Box */}
        {inputMode === 'upload' && (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all duration-200 ${
              isDragging
                ? 'border-indigo-500 bg-indigo-50/50 scale-[1.01]'
                : validLeadsCount > 0
                ? 'border-emerald-300 bg-emerald-50/20 hover:bg-emerald-50/30'
                : 'border-slate-300 bg-white/50 hover:bg-slate-50/80 hover:border-indigo-400'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept=".csv,text/csv,text/plain"
              className="hidden"
            />
            <div className="flex flex-col items-center justify-center space-y-2">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-xs transition-colors ${
                  validLeadsCount > 0
                    ? 'bg-emerald-100 text-emerald-600 border border-emerald-200'
                    : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                }`}
              >
                {validLeadsCount > 0 ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                ) : (
                  <FileSpreadsheet className="w-6 h-6" />
                )}
              </div>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-800">
                  {validLeadsCount > 0
                    ? `${validLeadsCount} valid leads loaded`
                    : 'Drop your CSV list here, or browse files'}
                </p>
                <p className="text-xs text-slate-500">
                  Accepts RFC 4180 CSV with headers (e.g. firstName, email, company).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Paste Mode: Raw Text Area */}
        {inputMode === 'paste' && (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={rawCsv}
              onChange={(e) => handleProcessCsv(e.target.value)}
              placeholder="Paste raw CSV lines here, e.g.:&#10;firstName,lastName,email,company&#10;Alex,Smith,alex@example.com,Acme"
              className="w-full font-mono text-xs p-3 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
            />
          </div>
        )}
      </div>

      {/* Validation Error Message */}
      {validationError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Audience Stats Badge Bar */}
      {totalLeadsCount > 0 && (
        <div className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                Total Rows
              </span>
              <span className="text-sm font-mono font-bold text-slate-900">
                {totalLeadsCount.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                Valid Leads
              </span>
              <span className="text-sm font-mono font-bold text-emerald-700">
                {validLeadsCount.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                Skipped / Invalid
              </span>
              <span className="text-sm font-mono font-bold text-amber-700">
                {parsedData.invalidCount.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Detected Headers & Sample Table Preview */}
      {previewRows.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
              <span>Preview Sample</span>
              <span className="text-[11px] font-normal text-slate-400">
                (Showing first {previewRows.length} of {validLeadsCount} rows)
              </span>
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              Columns: {parsedData.headers.join(', ')}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs max-h-48">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-medium font-mono">
                  {parsedData.headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {previewRows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-slate-50/50">
                    {parsedData.headers.map((h, colIdx) => (
                      <td key={colIdx} className="px-3 py-2 whitespace-nowrap">
                        {row[h] || <span className="text-slate-300 italic">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Modal to Inspect / Export Excluded Leads */}
      <Dialog open={isExcludedModalOpen} onOpenChange={setIsExcludedModalOpen}>
        <DialogContent open={isExcludedModalOpen} className="max-w-xl glass border border-slate-200/80 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-600">
                <ShieldAlert className="w-5 h-5" />
                <DialogTitle className="text-base font-bold text-slate-900">
                  Excluded Leads ({totalExcluded})
                </DialogTitle>
              </div>
            </div>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              These contacts are listed in the suppression register for{' '}
              <span className="font-semibold text-slate-700 font-mono">{activeDomain}</span> and have
              been automatically quarantined to protect your sending reputation.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            {/* Reason Summary Pills */}
            <div className="flex flex-wrap gap-2">
              {Object.entries(reasonBreakdown).map(([reason, count]) => (
                <div
                  key={reason}
                  className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5"
                >
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="capitalize">{reason.replace('_', ' ')}:</span>
                  <span className="font-bold text-slate-900">{count}</span>
                </div>
              ))}
            </div>

            {/* Excluded Contacts List */}
            <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200/80 bg-white/60 p-2 divide-y divide-slate-100">
              {suppressedRecipients.map((s, idx) => (
                <div key={idx} className="py-2 px-2 flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-800">{s.email}</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 capitalize">
                    {s.reason.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>

            {/* Actions: Export CSV or Close */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
              <button
                type="button"
                onClick={handleExportExcluded}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Excluded CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setIsExcludedModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
