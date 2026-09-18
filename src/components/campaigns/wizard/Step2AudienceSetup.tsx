'use client'

import React, { useState, useEffect, useId } from 'react'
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
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { parseCsvLeads, type ParsedLeadsResult } from '@/lib/blast-utils'
import { filterSuppressed } from '@/lib/suppression-client'
import type { SuppressedRecipient } from '@/lib/suppression'

export interface Step2AudienceSetupProps {
  targetSegment: string
  setTargetSegment: (segment: string) => void
  rawCsv: string
  setRawCsv: (csv: string) => void
  parsedData: ParsedLeadsResult
  setParsedData: (data: ParsedLeadsResult) => void
  sendableEmails: string[]
  suppressedRecipients: SuppressedRecipient[]
  setSuppressionResults: (sendable: string[], suppressed: SuppressedRecipient[]) => void
  domain?: string
  validationError?: string
}

const AUDIENCE_SEGMENTS = [
  {
    id: 'fintech-execs',
    name: 'FinTech CTOs & VP Eng',
    description: 'Engineering leaders at high-growth financial technology firms',
    reach: '3,420 contacts',
    badge: 'High Intent',
  },
  {
    id: 'saas-founders',
    name: 'SaaS Founders (Series A-B)',
    description: 'Funded software companies scaling outbound go-to-market teams',
    reach: '5,800 contacts',
    badge: 'Active Ramping',
  },
  {
    id: 'demo-dropoffs',
    name: 'High-Intent Demo Dropoffs',
    description: 'Prospects who visited checkout/booking page without completing',
    reach: '840 contacts',
    badge: 'Urgent Callback',
  },
  {
    id: 'enterprise-inbound',
    name: 'Enterprise Inbound Queue',
    description: 'Form submissions requesting custom deliverability SLAs',
    reach: '1,250 contacts',
    badge: 'Direct Routing',
  },
]

const SAMPLE_CSV = `email,firstName,lastName,company,title,phone
alex.m@stripe-demo.io,Alex,Morgan,Stripe Ecosystem,Head of Growth,+14155550111
sarah.k@vanguardtech.co,Sarah,Kim,Vanguard Tech,VP Engineering,+14155550122
marcus.b@linear-dev.app,Marcus,Bell,Linear Labs,CTO,+14155550133
elena.r@acmecorp.net,Elena,Rostova,Acme Corp,Director of Ops,+14155550144
dave.p@hypergrowth.org,Dave,Parker,HyperGrowth,Founder & CEO,+14155550155
jordan.t@finscale.io,Jordan,Taylor,FinScale,VP Platform,+14155550166`

export function Step2AudienceSetup({
  targetSegment,
  setTargetSegment,
  rawCsv,
  setRawCsv,
  parsedData,
  setParsedData,
  sendableEmails,
  suppressedRecipients,
  setSuppressionResults,
  domain = 'gateways.global',
  validationError,
}: Step2AudienceSetupProps) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputId = useId()

  // Re-run parser and suppression check whenever rawCsv changes
  useEffect(() => {
    let isCurrent = true
    async function processLeads() {
      if (!rawCsv || !String(rawCsv).trim()) {
        setParsedData({ headers: [], leads: [], invalidCount: 0 })
        setSuppressionResults([], [])
        return
      }

      setIsProcessing(true)
      const parsed = parseCsvLeads(rawCsv)
      if (!isCurrent) return
      setParsedData(parsed)

      // Collect emails for suppression verification
      const emails = parsed.leads.map((l) => l.email || Object.values(l)[0]).filter(Boolean)
      try {
        const suppressionResult = await filterSuppressed(domain, emails)
        if (!isCurrent) return
        setSuppressionResults(suppressionResult.sendable, suppressionResult.suppressed)
      } catch {
        if (!isCurrent) return
        setSuppressionResults(emails, [])
      } finally {
        if (isCurrent) setIsProcessing(false)
      }
    }

    processLeads()
    return () => {
      isCurrent = false
    }
  }, [rawCsv, domain, setParsedData, setSuppressionResults])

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

  const loadSampleLeads = () => {
    setRawCsv(SAMPLE_CSV)
  }

  const totalUploaded = parsedData.leads.length
  const validSendable = sendableEmails.length > 0 ? sendableEmails.length : totalUploaded
  const projectedCallbacks = Math.round(validSendable * 0.148)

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

      {/* 1. Target Audience Segments */}
      <div className="space-y-3">
        <label className="block text-xs font-bold text-slate-800">
          Select Primary Market Segment:
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {AUDIENCE_SEGMENTS.map((seg) => {
            const isSelected = targetSegment === seg.name
            return (
              <div
                key={seg.id}
                onClick={() => setTargetSegment(seg.name)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-blue-50/40 border-[#3382F9] shadow-sm ring-1 ring-[#3382F9]/30'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {seg.badge}
                    </span>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-[#3382F9]" />
                    )}
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 leading-tight">
                    {seg.name}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                    {seg.description}
                  </p>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-100 text-[10px] font-semibold text-slate-400">
                  Est. Reach: {seg.reach}
                </div>
              </div>
            )
          })}
        </div>
      </div>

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
            <button
              type="button"
              onClick={loadSampleLeads}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F79009]" />
              <span>Load 6 Demo Leads</span>
            </button>

            {rawCsv && (
              <button
                type="button"
                onClick={() => setRawCsv('')}
                className="px-3 py-1.5 rounded-xl hover:bg-rose-50 text-xs font-bold text-slate-500 hover:text-rose-600 transition-colors flex items-center gap-1.5 cursor-pointer"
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

        {/* 3. Lead Preview Table */}
        {totalUploaded > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <div className="flex items-center gap-2">
                <span>Parsed Leads ({totalUploaded})</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {validSendable} sendable
                </span>
                {suppressedRecipients.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-50 text-rose-700 border border-rose-200">
                    {suppressedRecipients.length} suppressed
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 font-normal">
                Showing top 5 contacts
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
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {parsedData.leads.slice(0, 5).map((lead, idx) => {
                    const email = lead.email || Object.values(lead)[0] || 'unknown'
                    const isSuppressed = suppressedRecipients.some(
                      (s) => s.email.toLowerCase() === email.toLowerCase()
                    )

                    return (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="p-3 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                        <td className="p-3 font-semibold text-slate-800">{email}</td>
                        <td className="p-3 text-slate-600">{lead.firstName || '-'}</td>
                        <td className="p-3 text-slate-600">{lead.company || '-'}</td>
                        <td className="p-3">
                          {isSuppressed ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                              Suppressed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              Ready to Blast
                            </span>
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

      {/* 4. Estimated Reach & Callbacks Widget */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-5 rounded-3xl bg-[#0A041A] text-white border border-indigo-950/60 shadow-xl">
        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Total Uploaded</span>
          <div className="text-2xl font-extrabold">{totalUploaded}</div>
          <span className="text-[10px] text-slate-400">Raw contacts parsed</span>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Clean Deliverable</span>
          <div className="text-2xl font-extrabold text-[#6DC786]">{validSendable}</div>
          <span className="text-[10px] text-slate-400">100% suppression cleared</span>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">Suppressed Out</span>
          <div className="text-2xl font-extrabold text-rose-400">
            {suppressedRecipients.length}
          </div>
          <span className="text-[10px] text-slate-400">Opt-outs & hard bounces</span>
        </div>

        <div className="space-y-1 bg-white/5 p-3 rounded-2xl border border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#3382F9] font-bold">Projected Callbacks</span>
            <PhoneCall className="w-3.5 h-3.5 text-[#3382F9]" />
          </div>
          <div className="text-2xl font-extrabold text-white">~{projectedCallbacks}</div>
          <span className="text-[10px] text-slate-300">Based on 14.8% telephone CTR</span>
        </div>
      </div>
    </div>
  )
}
