'use client'

import React from 'react'
import {
  EmailContentStudio,
} from '../EmailContentStudio'
import {
  Sparkles,
  AlertTriangle,
  HelpCircle,
  Tag,
  PhoneCall,
  Flame,
} from 'lucide-react'
import type {
  EmailBlock,
  CallbackPhoneSettings,
} from '@/lib/types/campaign-types'

export interface Step3ContentStudioProps {
  subject: string
  setSubject: (subject: string) => void
  blocks: EmailBlock[]
  setBlocks: (blocks: EmailBlock[]) => void
  rawHtml: string
  setRawHtml: (html: string) => void
  rawMarkdown?: string
  setRawMarkdown?: (md: string) => void
  callbackPhoneSettings: CallbackPhoneSettings
  setCallbackPhoneSettings: (settings: CallbackPhoneSettings) => void
  companyName?: string
  sampleLead?: {
    firstName?: string
    lastName?: string
    company?: string
    email?: string
    title?: string
  }
  validationError?: string
}

const AVAILABLE_MERGE_TAGS = [
  { tag: '{{firstName}}', label: 'First Name' },
  { tag: '{{company}}', label: 'Company' },
  { tag: '{{title}}', label: 'Job Title' },
  { tag: '{Quick question|Touching base}', label: 'Spintax Sample' },
]

export function Step3ContentStudio({
  subject,
  setSubject,
  blocks,
  setBlocks,
  rawHtml,
  setRawHtml,
  rawMarkdown,
  setRawMarkdown,
  callbackPhoneSettings,
  setCallbackPhoneSettings,
  companyName = 'gateways.global',
  sampleLead,
  validationError,
}: Step3ContentStudioProps) {
  const insertTokenIntoSubject = (token: string) => {
    setSubject(subject ? `${subject} ${token}` : token)
  }

  return (
    <div className="space-y-8">
      {/* Step Header Strip */}
      <div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-[#3382F9]/10 text-[#3382F9] border border-[#3382F9]/20">
            Step 3 of 4
          </span>
          <span className="text-xs text-slate-400 font-medium">Callback Email Studio</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 mt-2">
          Craft High-Converting Callback Copy
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl">
          Use the Visual Studio, edit raw HTML/Markdown, or let local Ollama compose your inbound callback pitch.
          The telephone banner connects directly to your live dispatcher desk.
        </p>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Subject Line Control Card */}
      <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <span>Subject Line</span>
            <span className="text-danger-strong">*</span>
            <span className="text-[11px] font-normal text-slate-400">
              (Supports Spintax &#123;A|B&#125; and Merge Tags)
            </span>
          </label>

          {/* Merge Tag Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1">
              <Tag className="w-3 h-3 text-[#3382F9]" />
              <span>Insert:</span>
            </span>
            {AVAILABLE_MERGE_TAGS.map((m) => (
              <button
                key={m.tag}
                type="button"
                onClick={() => insertTokenIntoSubject(m.tag)}
                className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] transition-colors cursor-pointer"
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="{Quick question|Touching base regarding} {{company}} deliverability"
          className="w-full px-4 py-3 rounded-2xl text-xs sm:text-sm font-semibold border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 transition-all text-slate-900"
        />
      </div>

      {/* Wrapped Email Content Studio */}
      <EmailContentStudio
        blocks={blocks}
        onBlocksChange={setBlocks}
        subject={subject}
        onSubjectChange={setSubject}
        rawHtml={rawHtml}
        onRawHtmlChange={setRawHtml}
        rawMarkdown={rawMarkdown}
        onRawMarkdownChange={setRawMarkdown}
        callbackPhoneSettings={callbackPhoneSettings}
        onCallbackPhoneChange={setCallbackPhoneSettings}
        companyName={companyName}
        sampleLead={sampleLead}
      />
    </div>
  )
}
