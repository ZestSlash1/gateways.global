'use client'

import React, { useState, useRef, useCallback } from 'react'
import { parseCsvLeads, type ParsedLeadsResult } from '@/lib/blast-utils'
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Users,
  Sparkles,
  FileText,
  Trash2,
} from 'lucide-react'

interface AudienceStepProps {
  campaignName: string
  setCampaignName: (name: string) => void
  rawCsv: string
  setRawCsv: (csv: string) => void
  parsedData: ParsedLeadsResult
  setParsedData: (data: ParsedLeadsResult) => void
  validationError?: string
}

const DEMO_CSV = `firstName,lastName,email,company,title
Alex,Mercer,alex.m@vanguardtech.co,Vanguard Tech,VP Engineering
Elena,Rostova,elena@hypergrowth.io,HyperGrowth,Head of Growth
Marcus,Vance,marcus.v@acmecorp.io,Acme Corp,Director of Outbound
Sarah,Jenkins,sarah.j@finscale.org,FinScale,Chief Revenue Officer
Liam,Chen,liam.c@cloudpeak.dev,CloudPeak,Outreach Lead
Dave,Kowalski,dave.k@stellarscale.net,StellarScale,Founder & CEO`

export function AudienceStep({
  campaignName,
  setCampaignName,
  rawCsv,
  setRawCsv,
  parsedData,
  setParsedData,
  validationError,
}: AudienceStepProps) {
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload')
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleProcessCsv = useCallback(
    (content: string) => {
      setRawCsv(content)
      const result = parseCsvLeads(content)
      setParsedData(result)
    },
    [setRawCsv, setParsedData]
  )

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

      {/* Input Mode Switcher & Quick Demo */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/60 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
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
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                inputMode === 'paste'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Paste Text / CSV</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 p-3 sm:p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80">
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
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 text-xs">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5 flex-wrap">
              <span>Preview Sample</span>
              <span className="text-[11px] font-normal text-slate-400">
                (Showing first {previewRows.length} of {validLeadsCount} rows)
              </span>
            </span>
            <span className="text-[11px] text-slate-500 font-mono truncate max-w-full">
              Columns: {parsedData.headers.join(', ')}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs max-h-48">
            <table className="w-full min-w-[500px] text-left text-xs border-collapse">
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
    </div>
  )
}
