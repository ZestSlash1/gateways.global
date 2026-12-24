'use client'

import React, { useState, useEffect, useRef } from 'react'
import {
  X,
  Sparkles,
  Send,
  Code,
  Eye,
  Sliders,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Mail,
  Zap,
  Tag,
  ShieldCheck,
  ChevronRight,
  Upload,
  FileCode,
  FileText,
  Calendar,
  DollarSign,
  User,
  Building,
  Briefcase,
  SlidersHorizontal,
  FileSpreadsheet,
  Download,
  Database,
  Brain,
  TrendingUp,
  Layers,
  Loader2,
  Users,
} from 'lucide-react'
import type { FleetAgentItem } from './FleetPanel'
import { exportCleanedWorkbook } from '@/lib/csv-importer'
import { useLeadListAudit } from './useLeadListAudit'
import {
  convertNormalTextToHtml,
  extractNormalTextFromHtml,
} from '@/lib/mission-template-converter'

interface MissionDrawerProps {
  agent: FleetAgentItem | null
  isOpen: boolean
  onClose: () => void
  onMissionCreated?: () => void
  canEdit: boolean
}

const DEFAULT_NORMAL_TEXT = `Hi {{firstName}},

{{ai_intro}}

At Gateways Global, we specialize in high-deliverability cold infrastructure and autonomous outreach workflows tailored for scaling teams at {{company}}.

We are hosting a strategy session on {{date}} to review potential optimizations (estimated savings of {{amount}}).

Are you open to a brief 5-minute chat later this week?`

const DEFAULT_TEMPLATE = convertNormalTextToHtml(DEFAULT_NORMAL_TEXT)

export function MissionDrawer({
  agent,
  isOpen,
  onClose,
  onMissionCreated,
  canEdit,
}: MissionDrawerProps) {
  const [activeTab, setActiveTab] = useState<'content' | 'ai' | 'quota' | 'test'>('content')
  const [title, setTitle] = useState('Outreach Sprint')
  const [subject, setSubject] = useState('Quick question for {{company}}')
  const [editorMode, setEditorMode] = useState<'normal' | 'html' | 'preview'>('normal')
  const [normalText, setNormalText] = useState(DEFAULT_NORMAL_TEXT)
  const [bodyHtml, setBodyHtml] = useState(DEFAULT_TEMPLATE)
  const [aiPrompt, setAiPrompt] = useState('Mention their industry leadership or scaling challenges.')
  const [aiFallbackText, setAiFallbackText] = useState('I came across your profile and wanted to connect directly.')
  const [targetQuota, setTargetQuota] = useState(100)

  // HTML Template File upload state
  const templateFileInputRef = useRef<HTMLInputElement>(null)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)

  // Lead source mode: 'pool' (database) vs 'upload' (direct file upload)
  const [leadSource, setLeadSource] = useState<'pool' | 'upload'>('pool')
  const leadFileInputRef = useRef<HTMLInputElement>(null)
  const leadAudit = useLeadListAudit((assignable) => setTargetQuota(Math.min(1000, assignable)))
  const {
    file: leadFile,
    selectedSheet,
    availableSheets,
    isProcessing: isProcessingLeads,
    isAuditing: isAuditingLeads,
    isCheckingAllocation,
    auditProgress: leadAuditProgress,
    auditError: leadAuditError,
    allocationError,
    parseResult: leadParseResult,
    cleanContacts,
    assignableContacts,
    allocatedInFile,
    allocatedByDot,
    busy: leadsBusy,
  } = leadAudit

  // Continuous Learning state for Dot
  const [applyLearnings, setApplyLearnings] = useState(true)

  // Editable preview fields (adjust date, amount, prospect details)
  const [previewFields, setPreviewFields] = useState({
    firstName: 'Alex',
    lastName: 'Mercer',
    company: 'Stripe',
    jobTitle: 'VP of Infrastructure',
    date: 'Thursday, Oct 15 at 2:00 PM EST',
    amount: '$5,000',
    aiHook: 'Noticed Stripe’s recent expansion in global cross-border payments.',
  })

  // Test send states
  const [testEmail, setTestEmail] = useState('')
  const [testSending, setTestSending] = useState(false)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)

  // Launch states
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)

  useEffect(() => {
    if (agent) {
      setTitle(`${agent.displayName}'s Outreach Sprint`)
    }
    // Cleanly reset upload state whenever drawer opens or agent switches
    if (isOpen) {
      leadAudit.reset()
      setLaunchError(null)
      setTestResult(null)
      setTargetQuota(200)
    }
  }, [agent?.id, isOpen])

  if (!isOpen || !agent) return null

  const assignableCount = assignableContacts.length
  const launchCount = Math.min(targetQuota, assignableCount)
  // 1-based positions among the file's clean leads, e.g. "#501-#1000".
  const firstPick = launchCount > 0 ? cleanContacts.indexOf(assignableContacts[0]) + 1 : 0
  const lastPick = launchCount > 0 ? cleanContacts.indexOf(assignableContacts[launchCount - 1]) + 1 : 0
  const handleNormalTextChange = (text: string) => {
    setNormalText(text)
    setBodyHtml(convertNormalTextToHtml(text))
  }

  const handleRawHtmlChange = (html: string) => {
    setBodyHtml(html)
  }

  const switchEditorMode = (newMode: 'normal' | 'html' | 'preview') => {
    if (newMode === 'html' && editorMode === 'normal') {
      // Sync HTML from latest normal text
      setBodyHtml(convertNormalTextToHtml(normalText))
    } else if (newMode === 'normal' && editorMode === 'html') {
      // Extract clean paragraphs from HTML
      const extracted = extractNormalTextFromHtml(bodyHtml)
      if (extracted) {
        setNormalText(extracted)
      }
    }
    setEditorMode(newMode)
  }

  const insertTag = (tag: string) => {
    if (editorMode === 'normal') {
      const nextText = normalText ? `${normalText} ${tag}` : tag
      setNormalText(nextText)
      setBodyHtml(convertNormalTextToHtml(nextText))
    } else {
      setBodyHtml((prev) => prev + tag)
    }
  }

  const handleTemplateFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadedFileName(file.name)
    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      if (content) {
        setBodyHtml(content)
        const extracted = extractNormalTextFromHtml(content)
        setNormalText(extracted || content)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  // Handle lead list file upload with full preflight audit
  const handleLeadFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    processLeadFile(file)
    e.target.value = ''
  }

  const processLeadFile = leadAudit.process
  const handleSheetChange = leadAudit.changeSheet

  // Sample live email rendering using configured preview fields
  const sampleRenderedHtml = bodyHtml
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewFields.firstName)
    .replace(/\{\{\s*first_name\s*\}\}/gi, previewFields.firstName)
    .replace(/\{\{\s*lastName\s*\}\}/gi, previewFields.lastName)
    .replace(/\{\{\s*company\s*\}\}/gi, previewFields.company)
    .replace(/\{\{\s*jobTitle\s*\}\}/gi, previewFields.jobTitle)
    .replace(/\{\{\s*date\s*\}\}/gi, previewFields.date)
    .replace(/\{\{\s*meetingDate\s*\}\}/gi, previewFields.date)
    .replace(/\{\{\s*amount\s*\}\}/gi, previewFields.amount)
    .replace(/\{\{\s*(ai_intro|ai_hook)\s*\}\}/gi, previewFields.aiHook)
    .replace(
      /\{\{\s*signature\s*\}\}/gi,
      agent.signatureHtml ||
        `<br>Best regards,<br><b>${agent.displayName}</b><br><i>${agent.title || 'Outreach Specialist'}</i>`
    )

  const renderedSubject = subject
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewFields.firstName)
    .replace(/\{\{\s*company\s*\}\}/gi, previewFields.company)
    .replace(/\{\{\s*date\s*\}\}/gi, previewFields.date)
    .replace(/\{\{\s*amount\s*\}\}/gi, previewFields.amount)

  const handleTestSend = async () => {
    if (!testEmail || !testEmail.includes('@')) {
      setTestResult({ success: false, message: 'Please enter a valid email address.' })
      return
    }

    setTestSending(true)
    setTestResult(null)

    try {
      const res = await fetch('/api/fleet/missions/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dotId: agent.dotId,
          agentEmail: agent.email,
          testEmail,
          testRecipientEmail: testEmail,
          subject,
          bodyHtml,
          aiPrompt,
          aiFallbackText,
          customVariables: {
            date: previewFields.date,
            meetingDate: previewFields.date,
            amount: previewFields.amount,
            firstName: previewFields.firstName,
            lastName: previewFields.lastName,
            company: previewFields.company,
            jobTitle: previewFields.jobTitle,
          },
        }),
      })

      const json = await res.json()
      if (json.ok) {
        setTestResult({
          success: true,
          message: `Preview successfully dispatched to ${testEmail} from ${agent.email}!`,
        })
      } else {
        setTestResult({
          success: false,
          message: json.error || 'Failed to send test preview email.',
        })
      }
    } catch (err) {
      setTestResult({
        success: false,
        message: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setTestSending(false)
    }
  }

  const handleLaunchMission = async () => {
    if (!canEdit) return
    setLaunching(true)
    setLaunchError(null)

    try {
      // Uploaded list: the next clean leads no other Dot has, capped by targetQuota
      const uploadedLeads =
        leadSource === 'upload' && leadParseResult
          ? assignableContacts
              .slice(0, targetQuota)
              .map((c) => ({
                email: c.email,
                firstName: c.firstName,
                lastName: c.lastName,
                company: c.company,
              }))
          : undefined

      const res = await fetch('/api/fleet/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dotId: agent.dotId,
          title,
          subject,
          bodyHtml,
          aiPrompt,
          aiFallbackText,
          targetLeadCount: uploadedLeads ? uploadedLeads.length : targetQuota,
          uploadedLeads,
        }),
      })

      const json = await res.json()
      if (json.ok) {
        if (onMissionCreated) onMissionCreated()
        onClose()
      } else {
        setLaunchError(json.error || 'Failed to launch mission.')
      }
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : String(err))
    } finally {
      setLaunching(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-3xl bg-white text-slate-900 h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-md">
              {agent.displayName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-slate-900 text-base">Configure Dot Mission</h2>
                <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {agent.dotId}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Persona: <b className="text-slate-800">{agent.displayName}</b> ({agent.email})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex gap-4 text-xs font-medium bg-slate-50">
          <button
            onClick={() => setActiveTab('content')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'content'
                ? 'border-indigo-500 text-indigo-700 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <Code className="h-3.5 w-3.5" />
            HTML Content
          </button>
          <button
            onClick={() => setActiveTab('ai')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'ai'
                ? 'border-indigo-500 text-indigo-700 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Infill & Learning
          </button>
          <button
            onClick={() => setActiveTab('quota')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'quota'
                ? 'border-indigo-500 text-indigo-700 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Leads & Quota
          </button>
          <button
            onClick={() => setActiveTab('test')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'test'
                ? 'border-indigo-500 text-indigo-700 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Test Preview
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-white/80">
          {/* TAB 1: HTML CONTENT */}
          {activeTab === 'content' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Mission Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition"
                  placeholder="e.g. Q4 Fintech VP Outbound"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Subject Line</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition"
                  placeholder="e.g. Quick question regarding {{company}}"
                />
              </div>

              {/* Upload & Tag Header */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-600">Insert Merge Tags:</span>
                    <input
                      ref={templateFileInputRef}
                      type="file"
                      accept=".html,.htm,.txt"
                      onChange={handleTemplateFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => templateFileInputRef.current?.click()}
                      className="text-[11px] font-medium px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                      title="Upload an existing HTML pitch template from disk"
                    >
                      <Upload className="h-3 w-3" />
                      Upload HTML File
                    </button>
                  </div>

                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => switchEditorMode('normal')}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition flex items-center gap-1.5 ${
                        editorMode === 'normal'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <FileText className="h-3 w-3" />
                      Normal Text (Auto-HTML)
                    </button>
                    <button
                      type="button"
                      onClick={() => switchEditorMode('html')}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition flex items-center gap-1.5 ${
                        editorMode === 'html'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <Code className="h-3 w-3" />
                      Raw HTML
                    </button>
                    <button
                      type="button"
                      onClick={() => switchEditorMode('preview')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition flex items-center gap-1.5 ${
                        editorMode === 'preview'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      Live Preview & Fields
                    </button>
                  </div>
                </div>

                {/* Upload Notification Badge */}
                {uploadedFileName && (
                  <div className="mb-2.5 p-2.5 px-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between text-xs text-indigo-800">
                    <div className="flex items-center gap-2">
                      <FileCode className="h-4 w-4 text-indigo-700" />
                      <span>
                        Loaded from file: <b className="text-slate-900 font-mono">{uploadedFileName}</b>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedFileName(null)
                        setBodyHtml(DEFAULT_TEMPLATE)
                        setNormalText(DEFAULT_NORMAL_TEXT)
                      }}
                      className="text-[11px] text-indigo-700 hover:text-slate-900 underline cursor-pointer"
                    >
                      Reset default
                    </button>
                  </div>
                )}

                {/* Color-Coded Syntax Merge Tag Pills */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {[
                    { tag: '{{firstName}}', label: 'First Name', color: 'emerald' },
                    { tag: '{{company}}', label: 'Company', color: 'emerald' },
                    { tag: '{{jobTitle}}', label: 'Job Title', color: 'emerald' },
                    { tag: '{{date}}', label: 'Meeting Date', color: 'amber' },
                    { tag: '{{amount}}', label: 'Amount / Price', color: 'amber' },
                    { tag: '{{ai_intro}}', label: 'AI Dynamic Hook', color: 'indigo' },
                    { tag: '{{signature}}', label: 'Dot Signature', color: 'slate' },
                  ].map(({ tag, label, color }) => {
                    const colorClasses =
                      color === 'emerald'
                        ? 'bg-success-subtle text-success-strong border-success/30 hover:bg-success/20'
                        : color === 'amber'
                        ? 'bg-warning-subtle text-warning-strong border-warning/30 hover:bg-warning/20'
                        : color === 'indigo'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                        : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'

                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => insertTag(tag)}
                        className={`text-[11px] font-mono px-2.5 py-1 rounded-md border transition cursor-pointer ${colorClasses}`}
                        title={`Insert ${label} placeholder`}
                      >
                        + {tag}
                      </button>
                    )
                  })}
                </div>

                {/* Main View: Normal Text vs Raw HTML vs Live Preview with Editable Fields */}
                {editorMode === 'normal' ? (
                  <div className="relative">
                    <textarea
                      rows={14}
                      value={normalText}
                      onChange={(e) => handleNormalTextChange(e.target.value)}
                      placeholder="Write your email body here like a normal message. Blank lines separate paragraphs..."
                      className="w-full font-sans text-xs p-3.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 text-slate-900 leading-relaxed shadow-inner placeholder:text-slate-400"
                    />
                    <div className="flex justify-between items-center text-[10px] text-slate-500 mt-1 px-1">
                      <span className="flex items-center gap-1.5 text-success-strong font-medium">
                        <CheckCircle2 className="h-3 w-3 text-success-strong" />
                        Auto-HTML enabled: Paragraphs automatically convert to responsive email markup with signature.
                      </span>
                      <span>
                        {normalText.length} text chars &bull; {bodyHtml.length} HTML chars
                      </span>
                    </div>
                  </div>
                ) : editorMode === 'html' ? (
                  <div className="relative">
                    <textarea
                      rows={14}
                      value={bodyHtml}
                      onChange={(e) => handleRawHtmlChange(e.target.value)}
                      className="w-full font-mono text-xs p-3.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 text-slate-900 leading-relaxed shadow-inner"
                    />
                    <div className="flex justify-between items-center text-[10px] text-slate-600 mt-1 px-1">
                      <span>HTML template with support for CSS inline styles and RFC-compliant markup.</span>
                      <span>{bodyHtml.length} characters</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Editable Preview Fields */}
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-700" />
                        Editable Preview Fields (adjust to see real-time interpolation):
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <Calendar className="h-3 w-3 text-warning-strong" />
                            Date / Meeting ({'{{date}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.date}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, date: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="Thursday at 2:00 PM EST"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <DollarSign className="h-3 w-3 text-warning-strong" />
                            Amount / Pricing ({'{{amount}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.amount}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, amount: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="$5,000"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <User className="h-3 w-3 text-success-strong" />
                            Prospect Name ({'{{firstName}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.firstName}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, firstName: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="Alex"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <Building className="h-3 w-3 text-success-strong" />
                            Company ({'{{company}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.company}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, company: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="Stripe"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <Briefcase className="h-3 w-3 text-success-strong" />
                            Job Title ({'{{jobTitle}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.jobTitle}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, jobTitle: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="VP of Infrastructure"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-medium text-slate-600 flex items-center gap-1 mb-1">
                            <Sparkles className="h-3 w-3 text-indigo-700" />
                            AI Hook ({'{{ai_intro}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.aiHook}
                            onChange={(e) => setPreviewFields((p) => ({ ...p, aiHook: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                            placeholder="Simulated dynamic hook"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Email Client Live Preview Card */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 shadow-xl">
                      <div className="px-4 py-2.5 bg-white border-b border-slate-200 text-[11px] space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600 font-medium w-14">From:</span>
                          <span className="text-slate-800 font-mono">
                            <b>{agent.displayName}</b> &lt;{agent.email}&gt;
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600 font-medium w-14">To:</span>
                          <span className="text-slate-700 font-mono">
                            {previewFields.firstName} &lt;{previewFields.firstName.toLowerCase()}@{previewFields.company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com&gt;
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600 font-medium w-14">Subject:</span>
                          <span className="text-slate-900 font-semibold">{renderedSubject}</span>
                        </div>
                      </div>

                      {/* Rendered HTML Body */}
                      <div className="p-6 bg-[#FFFFFF] text-[#0F172A] min-h-[220px]">
                        <div dangerouslySetInnerHTML={{ __html: sampleRenderedHtml }} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: AI DYNAMIC INFILL & CONTINUOUS LEARNING */}
          {activeTab === 'ai' && (
            <div className="space-y-5">
              {/* Dot Autonomous Learning Card */}
              <div className="p-4 bg-slate-50 rounded-xl border border-indigo-100 shadow-md space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Brain className="h-4 w-4 text-indigo-700" />
                    <span className="text-xs font-semibold text-slate-900">Dot Continuous Learning & Memory</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-success-subtle text-success-strong border border-success/30 flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Level 2 Autonomous Agent
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyLearnings}
                      onChange={(e) => setApplyLearnings(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <span>Apply Learned Intelligence</span>
                  </label>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  As <b>{agent.displayName}</b> sends outreach and prospect replies arrive, this Dot analyzes recipient
                  sentiment, extracts high-converting angles, and identifies objections to continuously self-tune pitch hooks.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                    <div className="text-[11px] font-medium text-success-strong flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5" /> High-Converting Angles (Learned)
                    </div>
                    <ul className="text-[11px] text-slate-700 space-y-1">
                      <li>• Tailored cold infrastructure performance</li>
                      <li>• Cross-border fintech compliance and latency</li>
                    </ul>
                  </div>

                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                    <div className="text-[11px] font-medium text-warning-strong flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" /> Objection Mitigations (Active)
                    </div>
                    <ul className="text-[11px] text-slate-700 space-y-1">
                      <li>• Avoid rigid monthly quotes; emphasize flexible pilot</li>
                      <li>• Pre-empt lock-in concerns with non-disruptive SMTP</li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* AI Instructions */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  AI Personalization Instruction Prompt
                </label>
                <textarea
                  rows={3}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  className="w-full text-xs p-3 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition"
                  placeholder="e.g. Compliment their company's recent engineering announcement and connect it to deliverability."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Safety Fallback Sentence
                </label>
                <input
                  type="text"
                  value={aiFallbackText}
                  onChange={(e) => setAiFallbackText(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition"
                  placeholder="Fallback if AI request times out"
                />
                <p className="text-[10px] text-slate-600 mt-1">
                  Inserted into <code className="font-mono text-indigo-700">{'{{ai_intro}}'}</code> if the LLM call times out or encounters network limits.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: LEADS & ESP MIX (WITH DIRECT LEAD UPLOAD!) */}
          {activeTab === 'quota' && (
            <div className="space-y-5">
              {/* Lead Source Toggle */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-2">Lead Source</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-50 rounded-xl border border-slate-200 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setLeadSource('pool')}
                    className={`py-2 px-3 rounded-lg flex items-center justify-center gap-2 cursor-pointer transition ${
                      leadSource === 'pool'
                        ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Database className="h-3.5 w-3.5" />
                    Database Pool (Auto-Balanced)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeadSource('upload')}
                    className={`py-2 px-3 rounded-lg flex items-center justify-center gap-2 cursor-pointer transition ${
                      leadSource === 'upload'
                        ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Lead List (.xlsx, .csv)
                  </button>
                </div>
              </div>

              {/* OPTION A: DIRECT LEAD FILE UPLOAD */}
              {leadSource === 'upload' ? (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                        <FileSpreadsheet className="h-4 w-4 text-indigo-700" />
                        Target List File (.xlsx, .csv, .tsv, .txt)
                      </div>
                      <input
                        ref={leadFileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv,.tsv,.txt"
                        onChange={handleLeadFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => leadFileInputRef.current?.click()}
                        className="text-xs font-medium px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {leadFile ? 'Choose Different File' : 'Select Lead File'}
                      </button>
                    </div>

                    {leadFile && (
                      <div className="text-xs text-slate-700 font-mono flex items-center gap-2">
                        <span className="text-success-strong font-semibold">{leadFile.name}</span>
                        <span className="text-slate-600">({(leadFile.size / 1024).toFixed(1)} KB)</span>
                      </div>
                    )}

                    {/* Multi-sheet selector for Excel workbooks */}
                    {availableSheets.length > 1 && (
                      <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 text-xs mt-2">
                        <div className="flex items-center gap-2 text-slate-700">
                          <FileSpreadsheet className="h-4 w-4 text-indigo-700" />
                          <span>Select Workbook Sheet:</span>
                        </div>
                        <select
                          value={selectedSheet}
                          onChange={(e) => handleSheetChange(e.target.value)}
                          className="bg-slate-50 text-indigo-700 font-semibold border border-indigo-100 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                        >
                          {availableSheets.map((s) => (
                            <option key={s.name} value={s.name}>
                              {s.name} ({s.rowCount.toLocaleString()} leads)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Processing / Auditing Indicator */}
                  {leadsBusy && (
                    <div className="p-4 bg-slate-50 rounded-xl border border-indigo-100 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-indigo-700 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" />
                          {isProcessingLeads
                            ? 'Parsing spreadsheet rows...'
                            : isCheckingAllocation
                            ? 'Checking which leads other Dots already have...'
                            : leadAuditProgress && leadAuditProgress.total > 0
                            ? `Auditing domains & mail servers (${leadAuditProgress.completed} of ${leadAuditProgress.total})...`
                            : 'Auditing syntax, duplicates, and mail servers...'}
                        </span>
                        {leadAuditProgress && (
                          <span className="font-mono text-xs font-bold text-indigo-700">
                            {leadAuditProgress.percent}%
                          </span>
                        )}
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-indigo-500 text-white h-1.5 rounded-full transition-all duration-300"
                          style={{ width: `${leadAuditProgress?.percent ?? 20}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Audit Warning if any */}
                  {leadAuditError && (
                    <div className="p-3 bg-warning-subtle border border-warning/30 rounded-xl text-xs text-warning-strong flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 text-warning-strong shrink-0 mt-0.5" />
                      <div>
                        Domain audit notice ({leadAuditError}) — showing syntax & duplicate hygiene results.
                      </div>
                    </div>
                  )}

                  {/* 6 Hygiene Metric Cards */}
                  {leadParseResult && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center text-xs">
                        <div className="p-3 rounded-xl bg-success-subtle border border-success/30">
                          <div className="text-lg font-bold text-success-strong">
                            {leadParseResult.valid.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">Well-formed (checked again before send)</div>
                        </div>

                        <div className="p-3 rounded-xl bg-danger-subtle border border-danger/30">
                          <div className="text-lg font-bold text-danger-strong">
                            {leadParseResult.invalidSyntax.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">Invalid Syntax</div>
                        </div>

                        <div className="p-3 rounded-xl bg-warning-subtle border border-warning/30">
                          <div className="text-lg font-bold text-warning-strong">
                            {leadParseResult.duplicates.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">Duplicates Stripped</div>
                        </div>

                        <div className="p-3 rounded-xl bg-warning-subtle border border-warning/30">
                          <div className="text-lg font-bold text-warning-strong">
                            {leadParseResult.likelyTypoDomain.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">Likely Typo Domain</div>
                        </div>

                        <div className="p-3 rounded-xl bg-danger-subtle border border-danger/30">
                          <div className="text-lg font-bold text-danger-strong">
                            {leadParseResult.noMailServer.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">No Mail Server</div>
                        </div>

                        <div className="p-3 rounded-xl bg-danger-subtle border border-danger/30">
                          <div className="text-lg font-bold text-danger-strong">
                            {leadParseResult.alreadySuppressed.toLocaleString()}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600">Already Suppressed</div>
                        </div>
                      </div>

                      {/* Leads other Dots already hold: skipped, never reassigned */}
                      {allocatedInFile > 0 && (
                        <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-800 flex items-start gap-2">
                          <Users className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" />
                          <div>
                            <b>{allocatedInFile.toLocaleString()}</b> leads in this list are already assigned to other Dots
                            {' '}({Array.from(allocatedByDot, ([name, n]) => `${name}: ${n.toLocaleString()}`).join(', ')})
                            {' '}and will be skipped.
                          </div>
                        </div>
                      )}
                      {allocationError && (
                        <div className="p-3 bg-warning-subtle border border-warning/30 rounded-xl text-xs text-warning-strong flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 text-warning-strong shrink-0 mt-0.5" />
                          <div>
                            Couldn&apos;t check which leads other Dots already have ({allocationError}). Launch still
                            skips them server-side, so this mission may get fewer than shown.
                          </div>
                        </div>
                      )}

                      {/* Target Quota Allocation Card for Uploaded List */}
                      {!isCheckingAllocation && cleanContacts.length > 0 && assignableCount === 0 && (
                        <div className="p-3 bg-danger-subtle border border-danger/30 rounded-xl text-xs text-danger-strong">
                          Every clean lead in this list is already assigned to another Dot. Upload a different list or sheet.
                        </div>
                      )}
                      {assignableCount > 0 && (
                        <div className="p-4 bg-slate-50 rounded-xl border border-indigo-100 space-y-3">
                          <div className="flex justify-between items-center">
                            <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-indigo-700" />
                              Leads to Allocate to this Mission
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                max={assignableCount}
                                value={targetQuota}
                                onChange={(e) => {
                                  const val = Number(e.target.value)
                                  setTargetQuota(Math.max(1, Math.min(assignableCount, val || 1)))
                                }}
                                className="w-24 text-right font-mono font-bold text-xs px-2.5 py-1 bg-white border border-indigo-200 rounded-lg text-success-strong focus:outline-none focus:border-indigo-500"
                              />
                              <span className="text-[11px] text-slate-600">/ {assignableCount.toLocaleString()}</span>
                            </div>
                          </div>

                          {/* Quick-select quota presets */}
                          <div className="flex items-center gap-1.5 pt-1">
                            <span className="text-[10px] text-slate-600 font-medium">Quick Preset:</span>
                            {[
                              { label: '500', count: 500 },
                              { label: '1,000', count: 1000 },
                              { label: '2,500', count: 2500 },
                              { label: 'All Unassigned', count: assignableCount },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => setTargetQuota(Math.min(assignableCount, preset.count))}
                                className={`text-[10px] font-mono px-2 py-0.5 rounded border transition cursor-pointer ${
                                  targetQuota === Math.min(assignableCount, preset.count)
                                    ? 'bg-indigo-600 text-white border-indigo-500 font-bold'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          <p className="text-[11px] text-slate-600">
                            Allocates the {allocatedInFile > 0 ? 'next' : 'first'}{' '}
                            <b className="text-success-strong">{launchCount.toLocaleString()}</b> unassigned clean leads
                            {' '}(#{firstPick.toLocaleString()}–#{lastPick.toLocaleString()} of {cleanContacts.length.toLocaleString()})
                            {' '}to <b>{agent.displayName}</b>.
                            {assignableCount > launchCount && (
                              <span className="text-slate-600">
                                {' '}({(assignableCount - launchCount).toLocaleString()} leads kept in reserve for other Dots).
                              </span>
                            )}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-slate-600">
                          Cleaned leads will be assigned directly to {agent.displayName} upon launch.
                        </span>
                        <button
                          type="button"
                          onClick={() => exportCleanedWorkbook(leadParseResult.contacts, leadFile?.name || 'cleaned_leads.xlsx')}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          Download Cleaned Excel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* OPTION B: DATABASE POOL */
                <div className="space-y-5">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-slate-800">Target Lead Quota</label>
                      <span className="text-xs font-bold text-indigo-700 font-mono">{targetQuota} Leads</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={500}
                      step={10}
                      value={targetQuota}
                      onChange={(e) => setTargetQuota(Number(e.target.value))}
                      className="w-full accent-indigo-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] text-slate-600 mt-0.5 font-mono">
                      <span>10 leads</span>
                      <span>100 leads</span>
                      <span>250 leads</span>
                      <span>500 leads</span>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <ShieldCheck className="h-4 w-4 text-success-strong" />
                      ESP Smart Balancer Distribution
                    </div>
                    <p className="text-xs text-slate-600">
                      Leads are carved out of the central database and interleaved round-robin to keep domain velocities
                      under ESP anti-spam trigger thresholds:
                    </p>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <div className="text-[11px] font-medium text-slate-600">Google (Gmail & MX)</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          ~{Math.round(targetQuota * 0.4)} leads <span className="text-[10px] text-slate-600 font-normal">(40%)</span>
                        </div>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <div className="text-[11px] font-medium text-slate-600">Microsoft (Outlook / 365)</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          ~{Math.round(targetQuota * 0.3)} leads <span className="text-[10px] text-slate-600 font-normal">(30%)</span>
                        </div>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <div className="text-[11px] font-medium text-slate-600">Yahoo & AOL</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          ~{Math.round(targetQuota * 0.2)} leads <span className="text-[10px] text-slate-600 font-normal">(20%)</span>
                        </div>
                      </div>
                      <div className="p-3 bg-white rounded-lg border border-slate-200">
                        <div className="text-[11px] font-medium text-slate-600">Corporate & B2B</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          ~{Math.round(targetQuota * 0.1)} leads <span className="text-[10px] text-slate-600 font-normal">(10%)</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TEST PREVIEW */}
          {activeTab === 'test' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Send Test Preview Email
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="operator@company.com"
                    className="flex-1 text-xs px-3.5 py-2.5 bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleTestSend}
                    disabled={testSending}
                    className="text-xs font-medium px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl disabled:opacity-50 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {testSending ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Send Test
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[10px] text-slate-600 mt-1">
                  Dispatches a live preview email via the assigned Dot persona mailbox ({agent.email}) using your configured date ({previewFields.date}) and amount ({previewFields.amount}).
                </p>
              </div>

              {testResult && (
                <div
                  className={`p-3.5 rounded-xl text-xs flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-success-subtle text-success-strong border border-success/30'
                      : 'bg-danger-subtle text-danger-strong border border-danger/30'
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="h-4 w-4 text-success-strong shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-danger-strong shrink-0 mt-0.5" />
                  )}
                  <div>{testResult.message}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          {launchError && (
            <div className="text-xs text-danger-strong flex items-center gap-1 mr-2">
              <AlertCircle className="h-3.5 w-3.5" />
              {launchError}
            </div>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium px-4 py-2 text-slate-600 hover:text-slate-900 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLaunchMission}
              disabled={launching || !canEdit || (leadSource === 'upload' && (leadsBusy || assignableCount === 0))}
              className="text-xs font-semibold px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 shadow-md disabled:opacity-50 transition cursor-pointer"
            >
              {launching ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Launching Mission...
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" />
                  Launch Mission ({leadSource === 'upload' && leadParseResult ? launchCount : targetQuota} Leads)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
