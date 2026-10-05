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
  Calendar,
  DollarSign,
  User,
  Building,
  Briefcase,
  SlidersHorizontal,
} from 'lucide-react'
import type { FleetAgentItem } from './FleetPanel'

interface MissionDrawerProps {
  agent: FleetAgentItem | null
  isOpen: boolean
  onClose: () => void
  onMissionCreated?: () => void
  canEdit: boolean
}

const DEFAULT_TEMPLATE = `<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
  <p>Hi {{firstName}},</p>
  <p>{{ai_intro}}</p>
  <p>At Gateways Global, we specialize in high-deliverability cold infrastructure and autonomous outreach workflows tailored for scaling teams at {{company}}.</p>
  <p>We are hosting a strategy session on <b>{{date}}</b> to review potential optimizations (estimated savings of <b>{{amount}}</b>).</p>
  <p>Are you open to a brief 5-minute chat later this week?</p>
  <div style="margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px;">
    {{signature}}
  </div>
</body>
</html>`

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
  const [bodyHtml, setBodyHtml] = useState(DEFAULT_TEMPLATE)
  const [aiPrompt, setAiPrompt] = useState('Mention their industry leadership or scaling challenges.')
  const [aiFallbackText, setAiFallbackText] = useState('I came across your profile and wanted to connect directly.')
  const [targetQuota, setTargetQuota] = useState(100)
  const [previewMode, setPreviewMode] = useState<'editor' | 'preview'>('editor')

  // File upload state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)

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
  }, [agent])

  if (!isOpen || !agent) return null

  const insertTag = (tag: string) => {
    setBodyHtml((prev) => prev + tag)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadedFileName(file.name)
    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      if (content) {
        setBodyHtml(content)
      }
    }
    reader.readAsText(file)
    // Clear input value so same file can be re-selected if needed
    e.target.value = ''
  }

  // Dynamic live preview generation using editable previewFields
  const sampleRenderedHtml = bodyHtml
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewFields.firstName || 'there')
    .replace(/\{\{\s*first_name\s*\}\}/gi, previewFields.firstName || 'there')
    .replace(/\{\{\s*lastName\s*\}\}/gi, previewFields.lastName || '')
    .replace(/\{\{\s*last_name\s*\}\}/gi, previewFields.lastName || '')
    .replace(/\{\{\s*company\s*\}\}/gi, previewFields.company || 'your company')
    .replace(/\{\{\s*jobTitle\s*\}\}/gi, previewFields.jobTitle || 'Team')
    .replace(/\{\{\s*job_title\s*\}\}/gi, previewFields.jobTitle || 'Team')
    .replace(/\{\{\s*date\s*\}\}/gi, previewFields.date || 'this week')
    .replace(/\{\{\s*meetingDate\s*\}\}/gi, previewFields.date || 'this week')
    .replace(/\{\{\s*amount\s*\}\}/gi, previewFields.amount || '$5,000')
    .replace(
      /\{\{\s*(ai_intro|ai_hook)\s*\}\}/gi,
      `<span style="background-color: #fef08a; color: #854d0e; padding: 2px 6px; border-radius: 4px; font-weight: 500;">[AI Hook: ${previewFields.aiHook}]</span>`
    )
    .replace(
      /\{\{\s*signature\s*\}\}/gi,
      agent.signatureHtml ||
        `<b>${agent.displayName}</b><br><span style="color: #64748b; font-size: 13px;">${agent.title || 'Outreach Specialist'}</span>`
    )

  // Subject line with variables resolved
  const renderedSubject = subject
    .replace(/\{\{\s*company\s*\}\}/gi, previewFields.company || 'your company')
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewFields.firstName || 'there')
    .replace(/\{\{\s*date\s*\}\}/gi, previewFields.date || 'this week')
    .replace(/\{\{\s*amount\s*\}\}/gi, previewFields.amount || '$5,000')

  const handleTestSend = async () => {
    if (!testEmail || !testEmail.includes('@')) {
      setTestResult({ success: false, message: 'Please enter a valid test recipient email address.' })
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
          subject,
          bodyHtml,
          aiPrompt,
          aiFallbackText,
          testEmail,
          customVariables: {
            date: previewFields.date,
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
          targetLeadCount: targetQuota,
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
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-3xl bg-slate-900 text-slate-100 h-full shadow-2xl flex flex-col border-l border-slate-800 animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              {agent.displayName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-slate-100 text-base">Configure Dot Mission</h2>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-400 border border-indigo-800">
                  {agent.dotId}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Persona: <b className="text-slate-200">{agent.displayName}</b> ({agent.email})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-800 flex gap-4 text-xs font-medium bg-slate-900">
          <button
            onClick={() => setActiveTab('content')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'content'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code className="h-3.5 w-3.5" />
            HTML Content
          </button>
          <button
            onClick={() => setActiveTab('ai')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'ai'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Dynamic Infill
          </button>
          <button
            onClick={() => setActiveTab('quota')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'quota'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Leads & ESP Mix
          </button>
          <button
            onClick={() => setActiveTab('test')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'test'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Test Preview
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-900/60">
          {/* TAB 1: CONTENT */}
          {activeTab === 'content' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Mission Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Q4 Fintech VP Outbound"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Subject Line</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Quick question regarding {{company}}"
                />
              </div>

              {/* Upload & Tag Header */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-400">Insert Merge Tags:</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".html,.htm,.txt"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 border border-indigo-800/80 flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                      title="Upload an existing HTML template from disk"
                    >
                      <Upload className="h-3 w-3" />
                      Upload HTML File
                    </button>
                  </div>

                  <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('editor')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition ${
                        previewMode === 'editor' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Code className="h-3 w-3 inline mr-1" />
                      Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('preview')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition ${
                        previewMode === 'preview' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Eye className="h-3 w-3 inline mr-1" />
                      Live Preview & Fields
                    </button>
                  </div>
                </div>

                {/* Upload Notification Badge */}
                {uploadedFileName && (
                  <div className="mb-2.5 p-2 px-3 rounded-lg bg-indigo-950/50 border border-indigo-800/70 flex items-center justify-between text-xs text-indigo-300">
                    <div className="flex items-center gap-2">
                      <FileCode className="h-4 w-4 text-indigo-400" />
                      <span>
                        Loaded from file: <b className="text-white">{uploadedFileName}</b>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedFileName(null)
                        setBodyHtml(DEFAULT_TEMPLATE)
                      }}
                      className="text-[11px] text-indigo-400 hover:text-indigo-200 underline cursor-pointer"
                    >
                      Reset default
                    </button>
                  </div>
                )}

                {/* Tag Chips */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {[
                    { tag: '{{firstName}}', label: 'First Name' },
                    { tag: '{{company}}', label: 'Company' },
                    { tag: '{{jobTitle}}', label: 'Job Title' },
                    { tag: '{{date}}', label: 'Meeting Date' },
                    { tag: '{{amount}}', label: 'Amount / Price' },
                    { tag: '{{ai_intro}}', label: 'AI Infill Hook' },
                    { tag: '{{signature}}', label: 'Dot Signature' },
                  ].map(({ tag, label }) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertTag(tag)}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-950 hover:text-indigo-300 border border-slate-700 text-slate-300 transition cursor-pointer"
                      title={`Insert ${label} placeholder`}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>

                {/* Main View: Editor vs Live Preview with Editable Fields */}
                {previewMode === 'editor' ? (
                  <div className="relative">
                    <textarea
                      rows={14}
                      value={bodyHtml}
                      onChange={(e) => setBodyHtml(e.target.value)}
                      className="w-full font-mono text-xs p-3.5 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-950 text-slate-100 leading-relaxed shadow-inner"
                    />
                    <div className="flex justify-between items-center text-[10px] text-slate-500 mt-1 px-1">
                      <span>HTML template with support for CSS inline styles and RFC-compliant markup.</span>
                      <span>{bodyHtml.length} characters</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Editable Preview Fields to Adjust Date, Amount, Prospect Details */}
                    <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                        Editable Preview Fields (adjust to test how recipient sees email):
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                        {/* Date Field */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <Calendar className="h-3 w-3 text-emerald-400" />
                            Date / Meeting ({'{{date}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.date}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, date: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="e.g. Thursday at 2:00 PM EST"
                          />
                        </div>

                        {/* Amount Field */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <DollarSign className="h-3 w-3 text-emerald-400" />
                            Amount / Pricing ({'{{amount}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.amount}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, amount: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="e.g. $5,000"
                          />
                        </div>

                        {/* Prospect Name */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <User className="h-3 w-3 text-sky-400" />
                            Prospect Name ({'{{firstName}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.firstName}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, firstName: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="e.g. Alex"
                          />
                        </div>

                        {/* Company */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <Building className="h-3 w-3 text-amber-400" />
                            Company ({'{{company}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.company}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, company: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="e.g. Stripe"
                          />
                        </div>

                        {/* Job Title */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <Briefcase className="h-3 w-3 text-purple-400" />
                            Job Title ({'{{jobTitle}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.jobTitle}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, jobTitle: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="e.g. VP of Infrastructure"
                          />
                        </div>

                        {/* AI Hook Text */}
                        <div>
                          <label className="text-[10px] font-medium text-slate-400 flex items-center gap-1 mb-1">
                            <Sparkles className="h-3 w-3 text-yellow-400" />
                            AI Hook ({'{{ai_intro}}'})
                          </label>
                          <input
                            type="text"
                            value={previewFields.aiHook}
                            onChange={(e) => setPreviewFields((prev) => ({ ...prev, aiHook: e.target.value }))}
                            className="w-full text-xs px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-indigo-500"
                            placeholder="Simulated dynamic hook"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Email Client Preview Card */}
                    <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950 shadow-lg">
                      {/* Chrome Header */}
                      <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-[11px] space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-medium w-14">From:</span>
                          <span className="text-slate-200">
                            <b>{agent.displayName}</b> &lt;{agent.email}&gt;
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-medium w-14">To:</span>
                          <span className="text-slate-300">
                            {previewFields.firstName} &lt;{previewFields.firstName.toLowerCase()}@{previewFields.company.toLowerCase().replace(/[^a-z0-9]/g, '')}.com&gt;
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 font-medium w-14">Subject:</span>
                          <span className="text-white font-semibold">{renderedSubject}</span>
                        </div>
                      </div>

                      {/* Rendered HTML Body */}
                      <div className="p-5 bg-white text-slate-900 min-h-[220px]">
                        <div
                          dangerouslySetInnerHTML={{
                            __html: sampleRenderedHtml,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: AI DYNAMIC INFILL */}
          {activeTab === 'ai' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-amber-950/40 rounded-xl border border-amber-800/80 text-xs text-amber-200 flex items-start gap-2.5">
                <Sparkles className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-white">How AI Infill Works:</span> When your HTML contains{' '}
                  <code className="bg-amber-900/60 px-1.5 py-0.5 rounded font-mono text-[11px] text-amber-300">
                    {'{{ai_intro}}'}
                  </code>
                  , the system generates a tailored 1–2 sentence contextual hook per lead using their profile.
                  If generation times out (&gt;3s), the fallback text is automatically used to guarantee zero send
                  delays.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  AI Personalization Instruction Prompt
                </label>
                <textarea
                  rows={3}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Compliment their company's recent engineering announcement and connect it to deliverability."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Safety Fallback Sentence
                </label>
                <input
                  type="text"
                  value={aiFallbackText}
                  onChange={(e) => setAiFallbackText(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Fallback if AI request times out"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Inserted into <code className="font-mono text-indigo-400">{'{{ai_intro}}'}</code> if the LLM call times out or encounters network limits.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: LEADS & ESP MIX */}
          {activeTab === 'quota' && (
            <div className="space-y-5">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-300">Target Lead Quota</label>
                  <span className="text-xs font-bold text-indigo-400 font-mono">{targetQuota} Leads</span>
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
                <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                  <span>10 leads</span>
                  <span>100 leads</span>
                  <span>250 leads</span>
                  <span>500 leads</span>
                </div>
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  ESP Smart Balancer Distribution
                </div>
                <p className="text-xs text-slate-400">
                  Leads are carved out of the central database and interleaved round-robin to keep domain velocities
                  under ESP anti-spam trigger thresholds:
                </p>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-[11px] font-medium text-slate-400">Google (Gmail & MX)</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      ~{Math.round(targetQuota * 0.4)} leads <span className="text-[10px] text-slate-400 font-normal">(40%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-[11px] font-medium text-slate-400">Microsoft (Outlook / 365)</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      ~{Math.round(targetQuota * 0.3)} leads <span className="text-[10px] text-slate-400 font-normal">(30%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-[11px] font-medium text-slate-400">Yahoo & AOL</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      ~{Math.round(targetQuota * 0.2)} leads <span className="text-[10px] text-slate-400 font-normal">(20%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-[11px] font-medium text-slate-400">Corporate & B2B</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      ~{Math.round(targetQuota * 0.1)} leads <span className="text-[10px] text-slate-400 font-normal">(10%)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: TEST PREVIEW */}
          {activeTab === 'test' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Send Test Preview Email
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="operator@company.com"
                    className="flex-1 text-xs px-3 py-2 bg-slate-950 text-slate-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleTestSend}
                    disabled={testSending}
                    className="text-xs font-medium px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-1.5 transition cursor-pointer"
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
                <p className="text-[10px] text-slate-400 mt-1">
                  Dispatches a live preview email via the assigned Dot persona mailbox ({agent.email}) using your configured date ({previewFields.date}) and amount ({previewFields.amount}).
                </p>
              </div>

              {testResult && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-800'
                      : 'bg-rose-950/50 text-rose-300 border border-rose-800'
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div>{testResult.message}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between">
          {launchError && (
            <div className="text-xs text-rose-400 flex items-center gap-1 mr-2">
              <AlertCircle className="h-3.5 w-3.5" />
              {launchError}
            </div>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium px-3.5 py-2 text-slate-400 hover:text-slate-200 rounded-lg transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLaunchMission}
              disabled={launching || !canEdit}
              className="text-xs font-semibold px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center gap-1.5 shadow-sm disabled:opacity-50 transition cursor-pointer"
            >
              {launching ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Carving Pool & Launching...
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" />
                  Launch Mission ({targetQuota} Leads)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
