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
} from 'lucide-react'
import { parseContactsFile, ParseResult } from '@/lib/csv-importer'
import { useModalA11y } from '@/components/ui/modal-trap'

interface CsvUploadModalProps {
  isOpen: boolean
  onClose: () => void
  onImportComplete?: (result: ParseResult) => void
}

export function CsvUploadModal({
  isOpen,
  onClose,
  onImportComplete,
}: CsvUploadModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [parseResult, setParseResult] = useState<ParseResult | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  const handleClose = () => {
    setFile(null)
    setParseResult(null)
    setIsProcessing(false)
    setIsSuccess(false)
    setParseError(null)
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
    if (!selectedFile) return
    processFile(selectedFile)
  }

  const processFile = (selectedFile: File) => {
    setFile(selectedFile)
    setIsProcessing(true)
    setParseError(null)

    parseContactsFile(selectedFile)
      .then((result) => {
        setParseResult(result)
        setIsProcessing(false)
      })
      .catch((err) => {
        setParseError(err instanceof Error ? err.message : 'Failed to parse file')
        setParseResult(null)
        setIsProcessing(false)
      })
  }

  const handleConfirmImport = () => {
    if (!parseResult) return
    setIsSuccess(true)
    setTimeout(() => {
      onImportComplete?.(parseResult)
      handleClose()
    }, 1200)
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
            Upload CSV, Excel, TSV, or TXT lists with automatic column mapping and pre-flight hygiene.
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
                Supports .CSV, .XLSX, .TSV, .TXT up to 50MB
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
              <FileSpreadsheet className="w-6 h-6 text-[#E11D48] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate max-w-[180px] sm:max-w-[240px]">
                  {file.name}
                </div>
                <div className="text-[10px] text-[#E11D48]">Couldn&apos;t read this file: {parseError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null)
                setParseError(null)
              }}
              className="text-xs font-semibold text-[#E11D48] hover:underline shrink-0 ml-2"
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
                className="text-xs font-semibold text-[#E11D48] hover:underline shrink-0 ml-2"
              >
                Change
              </button>
            </div>

            {/* Hygiene Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-[#E8F8EE] border border-[#6DC786]/20">
                <div className="text-base sm:text-lg font-bold text-[#2E8B57]">
                  {parseResult.valid.toLocaleString()}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  Valid Leads
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FFE4E6] border border-[#F43F5E]/20">
                <div className="text-base sm:text-lg font-bold text-[#E11D48]">
                  {parseResult.invalid}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  Invalid Syntax
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FEF4E6] border border-[#F79009]/20">
                <div className="text-base sm:text-lg font-bold text-[#D97706]">
                  {parseResult.duplicates}
                </div>
                <div className="text-[10px] font-semibold text-slate-600">
                  Duplicates Stripped
                </div>
              </div>
            </div>

            {/* Preview Sample List */}
            <div>
              <span className="text-[11px] font-bold text-slate-700 block mb-1">
                Preview Sample (First 3 Records):
              </span>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {parseResult.contacts.slice(0, 3).map((c) => (
                  <div
                    key={c.id}
                    className="p-2 rounded-lg bg-slate-50 text-[11px] flex items-center justify-between border border-slate-100"
                  >
                    <span className="font-medium text-slate-800 truncate mr-2">{c.email}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#E8F8EE] text-[#2E8B57] shrink-0">
                      {c.engagementTier} Tier
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Success Alert */}
        {isSuccess && (
          <div className="p-3 rounded-xl bg-[#E8F8EE] border border-[#6DC786]/30 flex items-center gap-2 text-xs font-bold text-[#2E8B57]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Contacts imported successfully! Reach updated.</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleClose}
            className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100 transition-colors text-center cursor-pointer"
          >
            Cancel
          </button>

          {file && parseResult && (
            <button
              type="button"
              disabled={parseResult.valid === 0 || isSuccess}
              onClick={handleConfirmImport}
              className="w-full sm:w-auto dispatch-pill-dark px-5 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <span>Confirm &amp; Import ({parseResult.valid})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
