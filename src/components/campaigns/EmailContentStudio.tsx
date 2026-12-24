'use client'

import React, { useState, useRef, useMemo } from 'react'
import {
  Sparkles,
  Code,
  Layers,
  Smartphone,
  Monitor,
  Upload,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  PhoneCall,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  Wand2,
  Copy,
  Check,
  Cpu,
} from 'lucide-react'
import {
  CallbackPhoneBlock,
  DEFAULT_CALLBACK_SETTINGS,
} from './CallbackPhoneBlock'
import type {
  EmailBlock,
  EmailBlockType,
  CallbackPhoneSettings,
  AiCopilotResponse,
} from '@/lib/types/campaign-types'
import { composeBodyTemplate, isRealCallbackNumber } from '@/lib/compose-email'
import { interpolateVariables, resolveSpintax } from '@/lib/blast-utils'

export interface EmailContentStudioProps {
  blocks: EmailBlock[]
  onBlocksChange: (blocks: EmailBlock[]) => void
  subject: string
  onSubjectChange?: (subject: string) => void
  rawHtml: string
  onRawHtmlChange: (html: string) => void
  rawMarkdown?: string
  onRawMarkdownChange?: (md: string) => void
  callbackPhoneSettings: CallbackPhoneSettings
  onCallbackPhoneChange: (settings: CallbackPhoneSettings) => void
  companyName?: string
  sampleLead?: {
    firstName?: string
    lastName?: string
    company?: string
    email?: string
    title?: string
  }
}

export const INITIAL_EMAIL_BLOCKS: EmailBlock[] = []

export function EmailContentStudio({
  blocks,
  onBlocksChange,
  subject,
  onSubjectChange,
  rawHtml,
  onRawHtmlChange,
  rawMarkdown,
  onRawMarkdownChange,
  callbackPhoneSettings = DEFAULT_CALLBACK_SETTINGS,
  onCallbackPhoneChange,
  companyName = 'gateways.global',
  sampleLead = {
    firstName: 'Jordan',
    lastName: 'Chen',
    company: 'Linear Labs',
    email: 'jordan@linearlabs.io',
    title: 'VP of Growth',
  },
}: EmailContentStudioProps) {
  const [activeTab, setActiveTab] = useState<'blocks' | 'code' | 'ai'>('blocks')
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [isCopilotLoading, setIsCopilotLoading] = useState(false)
  const [copilotPrompt, setCopilotPrompt] = useState('')
  const [copilotModel, setCopilotModel] = useState('llama3.2')
  const [copilotResult, setCopilotResult] = useState<AiCopilotResponse | null>(null)
  const [copilotError, setCopilotError] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)
  const [fileUploadError, setFileUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Merge data for interpolation (matches blast-worker.ts)
  const mergeData = useMemo<Record<string, string>>(() => ({
    firstName: sampleLead?.firstName || '',
    lastName: sampleLead?.lastName || '',
    company: sampleLead?.company || '',
    email: sampleLead?.email || '',
    title: sampleLead?.title || '',
  }), [sampleLead])

  // Composed email body template matching what is actually sent
  const composedBody = useMemo(() => {
    return composeBodyTemplate(blocks || [], String(rawHtml || ''), callbackPhoneSettings)
  }, [blocks, rawHtml, callbackPhoneSettings])

  // Resolved text with spintax and variables applied
  const resolvedBody = useMemo(() => {
    return interpolateVariables(resolveSpintax(composedBody), mergeData)
  }, [composedBody, mergeData])

  // Formatted HTML matching blast-worker.ts
  const previewHtml = useMemo(() => {
    if (!resolvedBody) return ''
    if (resolvedBody.includes('<')) return resolvedBody
    return resolvedBody
      .split('\n')
      .map((p) =>
        p.trim()
          ? `<p style="margin: 0 0 12px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b;">${p}</p>`
          : '<br/>'
      )
      .join('')
  }, [resolvedBody])

  const previewSubject = useMemo(() => {
    return interpolateVariables(resolveSpintax(subject || 'Quick question regarding deliverability'), mergeData)
  }, [subject, mergeData])

  // Block management
  const handleToggleBlock = (id: string) => {
    onBlocksChange(
      blocks.map((b) => (b.id === id ? { ...b, enabled: !b.enabled } : b))
    )
  }

  const handleDeleteBlock = (id: string) => {
    onBlocksChange(blocks.filter((b) => b.id !== id))
  }

  const handleMoveBlock = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= blocks.length) return
    const newBlocks = [...blocks]
    const temp = newBlocks[index]
    newBlocks[index] = newBlocks[targetIndex]
    newBlocks[targetIndex] = temp
    onBlocksChange(newBlocks)
  }

  const handleUpdateBlockContent = (id: string, content: string) => {
    onBlocksChange(
      blocks.map((b) => (b.id === id ? { ...b, content } : b))
    )
  }

  const handleAddBlock = (type: EmailBlockType) => {
    const newId = `b-${Date.now()}`
    let newBlock: EmailBlock

    switch (type) {
      case 'headline':
        newBlock = {
          id: newId,
          type: 'headline',
          title: 'Headline',
          content: 'Announcement for {{company}}',
          enabled: true,
          order: blocks.length,
          settings: { fontSize: 'lg', fontWeight: 'bold' },
        }
        break
      case 'value-props':
        newBlock = {
          id: newId,
          type: 'value-props',
          title: 'Value Points',
          content: 'Key Discussion Points:',
          enabled: true,
          order: blocks.length,
          settings: {
            valueProps: [
              { title: 'Reliability', desc: 'Direct infrastructure and low latency' },
              { title: 'Integration', desc: 'Custom enterprise integration' },
            ],
          },
        }
        break
      case 'button':
        newBlock = {
          id: newId,
          type: 'button',
          title: 'Action Button',
          content: 'Book 15-Min Meeting',
          enabled: true,
          order: blocks.length,
          settings: {
            buttonUrl: 'https://',
            buttonText: 'Schedule Meeting',
          },
        }
        break
      case 'divider':
        newBlock = {
          id: newId,
          type: 'divider',
          title: 'Divider Line',
          content: '',
          enabled: true,
          order: blocks.length,
        }
        break
      case 'callback-phone':
        newBlock = {
          id: newId,
          type: 'callback-phone',
          title: 'Callback Phone Line',
          content: callbackPhoneSettings?.displayFormattedNumber || '',
          enabled: true,
          order: blocks.length,
        }
        break
      default:
        newBlock = {
          id: newId,
          type: 'text',
          title: 'Body Text',
          content: 'Add your paragraph details here...',
          enabled: true,
          order: blocks.length,
        }
    }

    onBlocksChange([...blocks, newBlock])
  }

  // Handle file uploads (.html, .txt)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileUploadError(null)
    const file = e.target.files?.[0]
    if (!file) return

    const name = file.name.toLowerCase()
    if (!name.endsWith('.html') && !name.endsWith('.txt')) {
      setFileUploadError('Please upload a valid .html or .txt email template.')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (text) {
        onRawHtmlChange(text)
      }
    }
    reader.onerror = () => {
      setFileUploadError('Failed to read file contents.')
    }
    reader.readAsText(file)
    // Allow re-selecting the same template file after a change.
    e.target.value = ''
  }

  // AI Copilot trigger via /api/ai/ollama
  const triggerAiCopilot = async (
    mode: 'generate' | 'rewrite' | 'spintax' | 'callback-cta',
    overridePrompt?: string
  ) => {
    setIsCopilotLoading(true)
    setCopilotResult(null)
    setCopilotError(null)

    const promptToSend =
      overridePrompt ||
      copilotPrompt ||
      `Cold outreach email targeting tech companies offering infrastructure review`

    const currentCopy = blocks
      .filter((b) => b.enabled && (b.type === 'text' || b.type === 'headline'))
      .map((b) => b.content)
      .join('\n\n')

    try {
      const res = await fetch('/api/ai/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToSend,
          mode,
          model: copilotModel,
          currentCopy,
          callbackNumber: isRealCallbackNumber(callbackPhoneSettings?.phoneNumber)
            ? callbackPhoneSettings?.displayFormattedNumber
            : undefined,
        }),
      })

      const data: AiCopilotResponse = await res.json()
      if (!res.ok || !data.success || !data.text) {
        setCopilotError(data.offlineNotice || 'The AI copilot returned no output.')
      } else {
        setCopilotResult(data)
      }
    } catch {
      setCopilotError('Could not reach the AI copilot endpoint (http://localhost:11434).')
    } finally {
      setIsCopilotLoading(false)
    }
  }

  const applyCopilotResultToBlocks = () => {
    if (!copilotResult?.text) return

    const newBlocks: EmailBlock[] = [
      {
        id: 'b-headline',
        type: 'headline',
        title: 'Opening Hook',
        content: `Direct Note for {{company}}`,
        enabled: true,
        order: 0,
        settings: { fontSize: 'xl', fontWeight: 'bold' },
      },
      {
        id: 'b-story',
        type: 'text',
        title: 'Body Copy',
        content: copilotResult.text,
        enabled: true,
        order: 1,
        settings: { fontSize: 'base' },
      },
    ]

    if (isRealCallbackNumber(callbackPhoneSettings?.phoneNumber)) {
      newBlocks.push({
        id: 'b-callback',
        type: 'callback-phone',
        title: 'Callback Phone Line',
        content: callbackPhoneSettings?.displayFormattedNumber || '',
        enabled: true,
        order: 2,
      })
    }

    newBlocks.push({
      id: 'b-signoff',
      type: 'sign-off',
      title: 'Sign-off',
      content: 'Best regards,\nYour Team',
      enabled: true,
      order: 3,
    })

    onBlocksChange(newBlocks)
    // Clear rawHtml so the visual blocks are used
    onRawHtmlChange('')
    setActiveTab('blocks')
  }

  const hasRawHtml = Boolean(rawHtml && rawHtml.trim().length > 0)

  return (
    <div className="space-y-6">
      {/* Studio Header Toolbar & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-3xl bg-white border border-slate-200/80 shadow-xs">
        {/* Left: 3 Studio Mode Tabs */}
        <div className="inline-flex p-1 rounded-2xl bg-slate-100/90 border border-slate-200/60">
          <button
            type="button"
            onClick={() => setActiveTab('blocks')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'blocks'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#3382F9]" />
            <span>Visual Blocks</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('code')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'code'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Code className="w-3.5 h-3.5 text-success" />
            <span>Raw HTML</span>
            {hasRawHtml && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#3382F9]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'ai'
                ? 'bg-gradient-to-r from-[#0A041A] to-[#1E1B4B] text-white shadow-md'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-warning" />
            <span>AI Copilot</span>
          </button>
        </div>

        {/* Right: Device Preview & Actions */}
        <div className="flex items-center gap-2">
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-500 font-medium">
            <span>Previewing as:</span>
            <strong className="text-slate-800">{sampleLead?.firstName} @ {sampleLead?.company}</strong>
          </div>

          <div className="inline-flex p-1 rounded-2xl bg-slate-100 border border-slate-200/60">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                previewDevice === 'desktop'
                  ? 'bg-white text-[#3382F9] shadow-sm'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
              title="Desktop Email Preview"
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                previewDevice === 'mobile'
                  ? 'bg-white text-[#3382F9] shadow-sm'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
              title="Mobile Smartphone Preview"
            >
              <Smartphone className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid: Builder Canvas on Left, Live Render Preview on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ================= LEFT COLUMN: WORKSPACE / TABS (6 COLS) ================= */}
        <div className="lg:col-span-6 space-y-4">
          {/* TAB 1: VISUAL BLOCKS */}
          {activeTab === 'blocks' && (
            <div className="space-y-4">
              {hasRawHtml && (
                <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Raw HTML is currently set and takes precedence. Clear Raw HTML to use blocks.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRawHtmlChange('')}
                    className="text-xs font-bold text-blue-700 underline hover:text-blue-900 cursor-pointer shrink-0 ml-2"
                  >
                    Clear Raw HTML
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between px-1">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Email Structure Blocks</h3>
                  <p className="text-xs text-slate-500">
                    Arrange copy blocks. Blocks are rendered into the email body upon dispatch.
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleAddBlock('text')}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBlock('value-props')}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Points</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBlock('button')}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Button</span>
                  </button>
                </div>
              </div>

              {/* Block List */}
              <div className="space-y-3">
                {blocks.map((block, index) => {
                  const isCallbackBlock = block.type === 'callback-phone'

                  return (
                    <div
                      key={block.id}
                      className={`p-4 rounded-3xl border transition-all ${
                        isCallbackBlock
                          ? 'bg-[#0A041A]/5 border-[#3382F9]/60 shadow-md ring-1 ring-[#3382F9]/20'
                          : block.enabled
                          ? 'bg-white border-slate-200/80 shadow-xs'
                          : 'bg-slate-50/70 border-dashed border-slate-300 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-500 font-bold text-[11px] flex items-center justify-center">
                            {index + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            {block.title || block.type.toUpperCase()}
                          </span>

                          {isCallbackBlock && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#3382F9] text-white flex items-center gap-1">
                              <PhoneCall className="w-2.5 h-2.5" />
                              <span>PHONE CTA</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveBlock(index, 'up')}
                            disabled={index === 0}
                            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveBlock(index, 'down')}
                            disabled={index === blocks.length - 1}
                            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleBlock(block.id)}
                            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                            title={block.enabled ? 'Disable block' : 'Enable block'}
                          >
                            {block.enabled ? (
                              <Eye className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBlock(block.id)}
                            className="p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-danger-strong cursor-pointer"
                            title="Delete block"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Block Specific Edit Field */}
                      {isCallbackBlock ? (
                        <div className="space-y-2">
                          <CallbackPhoneBlock
                            settings={callbackPhoneSettings}
                            onChange={onCallbackPhoneChange}
                            isEditable={true}
                          />
                        </div>
                      ) : block.type === 'headline' ? (
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => handleUpdateBlockContent(block.id, e.target.value)}
                          placeholder="Compelling opening hook..."
                          className="w-full px-3 py-2 rounded-xl text-sm font-semibold border border-slate-200 focus:outline-none focus:border-[#3382F9]"
                        />
                      ) : block.type === 'sign-off' ? (
                        <textarea
                          rows={3}
                          value={block.content}
                          onChange={(e) => handleUpdateBlockContent(block.id, e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono border border-slate-200 focus:outline-none focus:border-[#3382F9] resize-none"
                        />
                      ) : (
                        <textarea
                          rows={4}
                          value={block.content}
                          onChange={(e) => handleUpdateBlockContent(block.id, e.target.value)}
                          placeholder="Type cold email body or {{mergeTags}}..."
                          className="w-full px-3 py-2 rounded-xl text-xs font-normal border border-slate-200 focus:outline-none focus:border-[#3382F9] resize-y"
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* TAB 2: RAW HTML & FILE UPLOAD */}
          {activeTab === 'code' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Direct HTML & Template Import</h3>
                  <p className="text-xs text-slate-500">
                    Paste raw HTML email copy or upload existing template files (.html, .txt).
                  </p>
                </div>
              </div>

              {/* File Upload Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="p-6 rounded-3xl border-2 border-dashed border-slate-200 hover:border-[#3382F9] bg-slate-50/50 hover:bg-[#3382F9]/5 transition-all text-center cursor-pointer group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.txt"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Upload className="w-6 h-6 text-slate-400 group-hover:text-[#3382F9] mx-auto mb-2 transition-colors" />
                <div className="text-xs font-bold text-slate-700">
                  Click to upload template (.html, .txt)
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Upload an HTML template to populate raw HTML
                </div>
              </div>

              {fileUploadError && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{fileUploadError}</span>
                </div>
              )}

              {/* Code Editor Textarea */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>HTML Source</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(rawHtml)
                        setCopiedCode(true)
                        setTimeout(() => setCopiedCode(false), 2000)
                      }}
                      className="hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3 h-3 text-success" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy HTML</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={14}
                  value={rawHtml}
                  onChange={(e) => onRawHtmlChange(e.target.value)}
                  className="w-full p-4 rounded-3xl bg-slate-900 text-emerald-400 font-mono text-xs border border-slate-800 focus:outline-none focus:ring-2 focus:ring-[#3382F9] leading-relaxed shadow-inner"
                  placeholder="<div>Write your custom HTML email here...</div>"
                />
              </div>
            </div>
          )}

          {/* TAB 3: AI COPILOT */}
          {activeTab === 'ai' && (
            <div className="p-5 rounded-3xl bg-[#0A041A] text-white border border-indigo-950/60 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#3382F9]/20 text-[#3382F9] flex items-center justify-center">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span>Local AI Copilot (Ollama)</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      http://localhost:11434
                    </div>
                  </div>
                </div>

                <select
                  value={copilotModel}
                  onChange={(e) => setCopilotModel(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-white border border-white/20 focus:outline-none focus:border-[#3382F9] cursor-pointer"
                >
                  <option value="llama3.2" className="bg-slate-900 text-white">llama3.2</option>
                  <option value="mistral:7b" className="bg-slate-900 text-white">mistral:7b</option>
                  <option value="qwen2.5" className="bg-slate-900 text-white">qwen2.5</option>
                  <option value="deepseek-r1" className="bg-slate-900 text-white">deepseek-r1</option>
                </select>
              </div>

              {/* AI Recipes */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-400">AI Presets:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('generate')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-[#3382F9]/20 border border-white/10 hover:border-[#3382F9]/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#3382F9]" />
                      <span>Generate Cold Outreach</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Writes targeted outreach copy tailored to recipient.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('spintax')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-[#6DC786]/20 border border-white/10 hover:border-[#6DC786]/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 text-[#6DC786]" />
                      <span>Rewrite with Spintax</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Injects &#123;A|B|C&#125; variants for copy rotation.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('rewrite')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-[#F79009]/20 border border-white/10 hover:border-[#F79009]/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5 text-[#F79009]" />
                      <span>Make More Concise</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Trims excess length for executive brevity.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('callback-cta')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-purple-500/20 border border-white/10 hover:border-purple-500/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <PhoneCall className="w-3.5 h-3.5 text-purple-400" />
                      <span>CTA Variants</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Generates 3 clear call-to-action proposals.
                    </div>
                  </button>
                </div>
              </div>

              {/* Custom Prompt */}
              <div className="space-y-1.5 pt-2">
                <label className="text-[11px] font-semibold text-slate-400">
                  Custom Prompt (Optional):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="e.g. Focus on deliverability improvements and infrastructure..."
                    className="flex-1 px-3 py-2 rounded-2xl bg-white/5 text-xs text-white border border-white/15 focus:outline-none focus:border-[#3382F9]"
                  />
                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('generate')}
                    disabled={isCopilotLoading}
                    className="px-4 py-2 rounded-2xl bg-[#3382F9] hover:bg-[#2563EB] text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                  >
                    {isCopilotLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Thinking...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Run</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {copilotError && (
                <div className="mt-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                  {copilotError}
                </div>
              )}

              {copilotResult && (
                <div className="mt-4 p-4 rounded-2xl bg-white/5 border border-white/15 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-[#6DC786] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Copilot Output</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 text-xs text-slate-200 font-mono whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed border border-white/5">
                    {copilotResult.text}
                  </div>

                  {copilotResult.suggestions && (
                    <div className="text-[11px] text-slate-400 space-y-1">
                      <strong className="text-slate-300">Tips:</strong>
                      <ul className="list-disc list-inside space-y-0.5 text-[10px]">
                        {copilotResult.suggestions.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={applyCopilotResultToBlocks}
                      className="px-4 py-2 rounded-xl bg-[#6DC786] hover:bg-[#5bb774] text-slate-950 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-md"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply to Visual Blocks</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================= RIGHT COLUMN: LIVE RECIPIENT PREVIEW (PREVIEW == SENT) ================= */}
        <div className="lg:col-span-6 sticky top-6">
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-md">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#6DC786]" />
                <span className="text-xs font-bold text-slate-800">
                  Recipient Preview ({previewDevice === 'desktop' ? 'Desktop' : 'Mobile 375px'})
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                Exact sent copy
              </span>
            </div>

            <div className="flex justify-center bg-slate-100/70 p-4 rounded-2xl border border-slate-200/60 overflow-hidden">
              <div
                className={`transition-all duration-300 bg-white shadow-xl ${
                  previewDevice === 'mobile'
                    ? 'w-[375px] rounded-[36px] border-[6px] border-slate-800 p-4 min-h-[520px]'
                    : 'w-full rounded-2xl border border-slate-200/90 p-6 min-h-[420px]'
                }`}
              >
                {previewDevice === 'mobile' && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold px-2 pb-3 mb-3 border-b border-slate-100">
                    <span>9:41 AM</span>
                    <div className="w-16 h-3.5 rounded-full bg-slate-900 mx-auto" />
                    <span>100%</span>
                  </div>
                )}

                {/* Email Client Header Bar */}
                <div className="space-y-1.5 pb-4 mb-4 border-b border-slate-100 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">Subject:</span>
                    <span className="font-bold text-slate-900 truncate max-w-[260px]">
                      {previewSubject}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">From:</span>
                    <span className="text-slate-600 font-medium">
                      Your selected sending mailbox
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">To:</span>
                    <span className="text-slate-600 font-medium">
                      {sampleLead?.firstName} {sampleLead?.lastName} &lt;{sampleLead?.email}&gt;
                    </span>
                  </div>
                </div>

                {/* Email Body Rendering (preview == sent) */}
                {composedBody.trim().length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl my-4">
                    No email copy yet. Add text blocks on the left or paste HTML in the Raw HTML tab.
                  </div>
                ) : (
                  <div
                    className="prose prose-sm text-xs text-slate-800 max-w-none leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
