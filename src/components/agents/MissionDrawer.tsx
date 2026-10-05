'use client'

import React, { useState, useEffect } from 'react'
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

  // Generate live preview with sample variables
  const sampleRenderedHtml = bodyHtml
    .replace(/\{\{\s*firstName\s*\}\}/gi, 'Alex')
    .replace(/\{\{\s*lastName\s*\}\}/gi, 'Mercer')
    .replace(/\{\{\s*company\s*\}\}/gi, 'Stripe')
    .replace(/\{\{\s*jobTitle\s*\}\}/gi, 'VP of Infrastructure')
    .replace(
      /\{\{\s*(ai_intro|ai_hook)\s*\}\}/gi,
      '<span style="background-color: #fef08a; padding: 2px 6px; border-radius: 4px; font-weight: 500;">[AI Hook: Noticed Stripe’s recent expansion in global cross-border payments.]</span>'
    )
    .replace(
      /\{\{\s*signature\s*\}\}/gi,
      agent.signatureHtml ||
        `<b>${agent.displayName}</b><br><span style="color: #64748b; font-size: 13px;">${agent.title || 'Outreach Specialist'}</span>`
    )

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
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              {agent.displayName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-slate-900 text-base">Configure Dot Mission</h2>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {agent.dotId}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Persona: <b>{agent.displayName}</b> ({agent.email})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex gap-4 text-xs font-medium">
          <button
            onClick={() => setActiveTab('content')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition ${
              activeTab === 'content'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Code className="h-3.5 w-3.5" />
            HTML Content
          </button>
          <button
            onClick={() => setActiveTab('ai')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition ${
              activeTab === 'ai'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Dynamic Infill
          </button>
          <button
            onClick={() => setActiveTab('quota')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition ${
              activeTab === 'quota'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Leads & ESP Mix
          </button>
          <button
            onClick={() => setActiveTab('test')}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition ${
              activeTab === 'test'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Test Preview
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: CONTENT */}
          {activeTab === 'content' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mission Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Q4 Fintech VP Outbound"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Line</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Quick question regarding {{company}}"
                />
              </div>

              {/* Tag Insertion Chips */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-slate-500">Insert Merge Tags:</span>
                  <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('editor')}
                      className={`px-2 py-0.5 rounded font-medium ${
                        previewMode === 'editor' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      <Code className="h-3 w-3 inline mr-1" />
                      Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('preview')}
                      className={`px-2 py-0.5 rounded font-medium ${
                        previewMode === 'preview' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      <Eye className="h-3 w-3 inline mr-1" />
                      Live Preview
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    '{{firstName}}',
                    '{{company}}',
                    '{{jobTitle}}',
                    '{{ai_intro}}',
                    '{{signature}}',
                  ].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertTag(tag)}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 border border-slate-200 text-slate-700 transition"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>

                {previewMode === 'editor' ? (
                  <textarea
                    rows={12}
                    value={bodyHtml}
                    onChange={(e) => setBodyHtml(e.target.value)}
                    className="w-full font-mono text-xs p-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-950 text-slate-100 leading-relaxed"
                  />
                ) : (
                  <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 min-h-[250px] text-xs">
                    <div className="bg-white p-4 rounded border border-slate-100 shadow-xs">
                      <div
                        dangerouslySetInnerHTML={{
                          __html: sampleRenderedHtml,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: AI DYNAMIC INFILL */}
          {activeTab === 'ai' && (
            <div className="space-y-4">
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">How AI Infill Works:</span> When your HTML contains{' '}
                  <code className="bg-amber-100 px-1 py-0.5 rounded font-mono text-[11px]">
                    {'{{ai_intro}}'}
                  </code>
                  , the system generates a tailored 1–2 sentence contextual hook per lead using their profile.
                  If generation times out (&gt;3s), the fallback text is automatically used to guarantee zero send
                  delays.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  AI Personalization Instruction Prompt
                </label>
                <textarea
                  rows={3}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Compliment their company's recent engineering announcement and connect it to deliverability."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Safety Fallback Sentence
                </label>
                <input
                  type="text"
                  value={aiFallbackText}
                  onChange={(e) => setAiFallbackText(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Fallback if AI request times out"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Inserted into <code className="font-mono">{'{{ai_intro}}'}</code> if the LLM call times out or encounters network limits.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: LEADS & ESP MIX */}
          {activeTab === 'quota' && (
            <div className="space-y-5">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-700">Target Lead Quota</label>
                  <span className="text-xs font-bold text-indigo-600 font-mono">{targetQuota} Leads</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={500}
                  step={10}
                  value={targetQuota}
                  onChange={(e) => setTargetQuota(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
                <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                  <span>10 leads</span>
                  <span>100 leads</span>
                  <span>250 leads</span>
                  <span>500 leads</span>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  ESP Smart Balancer Distribution
                </div>
                <p className="text-xs text-slate-500">
                  Leads are carved out of the central database and interleaved round-robin to keep domain velocities
                  under ESP anti-spam trigger thresholds:
                </p>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <div className="text-[11px] font-medium text-slate-500">Google (Gmail & MX)</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      ~{Math.round(targetQuota * 0.4)} leads <span className="text-[10px] text-slate-400 font-normal">(40%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <div className="text-[11px] font-medium text-slate-500">Microsoft (Outlook / 365)</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      ~{Math.round(targetQuota * 0.3)} leads <span className="text-[10px] text-slate-400 font-normal">(30%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <div className="text-[11px] font-medium text-slate-500">Yahoo & AOL</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      ~{Math.round(targetQuota * 0.2)} leads <span className="text-[10px] text-slate-400 font-normal">(20%)</span>
                    </div>
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-100 shadow-2xs">
                    <div className="text-[11px] font-medium text-slate-500">Corporate & B2B</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Send Test Preview Email
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="operator@company.com"
                    className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleTestSend}
                    disabled={testSending}
                    className="text-xs font-medium px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 transition cursor-pointer"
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
              </div>

              {testResult && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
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
            <div className="text-xs text-rose-600 flex items-center gap-1 mr-2">
              <AlertCircle className="h-3.5 w-3.5" />
              {launchError}
            </div>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium px-3.5 py-2 text-slate-600 hover:text-slate-800 rounded-lg transition"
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
