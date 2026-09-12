'use client'

import React, { useState, useRef } from 'react'
import {
  Sparkles,
  Code,
  Layers,
  Smartphone,
  Monitor,
  Upload,
  Download,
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
  FileText,
  HelpCircle,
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

export const INITIAL_EMAIL_BLOCKS: EmailBlock[] = [
  {
    id: 'b-headline',
    type: 'headline',
    title: 'Executive Hook',
    content: 'Scaling outbound deliverability for {{company}}',
    enabled: true,
    order: 0,
    settings: { fontSize: 'xl', fontWeight: 'bold' },
  },
  {
    id: 'b-story',
    type: 'text',
    title: 'Core Story & Problem',
    content:
      'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach volume. Most outbound teams waste 5+ hours every week troubleshooting mailbox bans and spam placement drops. We route your sending through dedicated gateways to ensure 99.2%+ inbox deliverability.',
    enabled: true,
    order: 1,
    settings: { fontSize: 'base' },
  },
  {
    id: 'b-callback',
    type: 'callback-phone',
    title: 'Priority Inbound Callback Desk',
    content: '+1 (800) 555-0199',
    enabled: true,
    order: 2,
  },
  {
    id: 'b-value-props',
    type: 'value-props',
    title: 'Key Infrastructure Highlights',
    content: 'Why enterprise growth leaders dial in directly:',
    enabled: true,
    order: 3,
    settings: {
      valueProps: [
        {
          title: '99.2% Verified Placement',
          desc: 'Automated SPF/DKIM/DMARC alignment across multi-cloud pools.',
        },
        {
          title: 'Direct Engineer Hotline',
          desc: 'Instant 3-minute technical triage with zero automated robot menus.',
        },
        {
          title: 'Zero Warmup Degradation',
          desc: 'Algorithmic jitter ensures continuous high-volume sending safety.',
        },
      ],
    },
  },
  {
    id: 'b-signoff',
    type: 'sign-off',
    title: 'Professional Sign-off',
    content: 'Best regards,\nAlex Vance\nInfrastructure Lead | Dispatch',
    enabled: true,
    order: 4,
    settings: {
      signOffName: 'Alex Vance',
      signOffTitle: 'Head of Outbound Infrastructure',
      signOffCompany: 'Dispatch (gateways.global)',
    },
  },
]

export function EmailContentStudio({
  blocks,
  onBlocksChange,
  subject,
  onSubjectChange,
  rawHtml,
  onRawHtmlChange,
  rawMarkdown = '',
  onRawMarkdownChange,
  callbackPhoneSettings,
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
  const [codeMode, setCodeMode] = useState<'html' | 'markdown'>('html')
  const [isCopilotLoading, setIsCopilotLoading] = useState(false)
  const [copilotPrompt, setCopilotPrompt] = useState('')
  const [copilotModel, setCopilotModel] = useState('llama3.2')
  const [copilotResult, setCopilotResult] = useState<AiCopilotResponse | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)
  const [fileUploadError, setFileUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Interpolation helper for preview
  const interpolate = (text: string) => {
    if (!text) return ''
    return text
      .replace(/\{\{firstName\|?[^}]*\}\}/gi, sampleLead.firstName || 'there')
      .replace(/\{\{company\|?[^}]*\}\}/gi, sampleLead.company || 'your team')
      .replace(/\{\{email\}\}/gi, sampleLead.email || 'lead@example.com')
      .replace(/\{\{title\}\}/gi, sampleLead.title || 'Growth Leader')
      .replace(/\{([^{}]+)\|([^{}]+)\}/g, '$1') // Resolve spintax to first option
  }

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
          content: 'New Key Announcement for {{company}}',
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
          content: 'Key Reasons to Connect:',
          enabled: true,
          order: blocks.length,
          settings: {
            valueProps: [
              { title: 'Zero Latency', desc: 'Direct SIP phone routing' },
              { title: 'Full Compliance', desc: 'Pre-registered carrier CNAM ID' },
            ],
          },
        }
        break
      case 'button':
        newBlock = {
          id: newId,
          type: 'button',
          title: 'Action Button',
          content: 'Book 5-Min Live Audit',
          enabled: true,
          order: blocks.length,
          settings: {
            buttonUrl: `tel:${callbackPhoneSettings.phoneNumber}`,
            buttonText: 'Dial Engineering Desk Now',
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

  // Handle file uploads (.html, .md, .txt)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileUploadError(null)
    const file = e.target.files?.[0]
    if (!file) return

    const name = file.name.toLowerCase()
    if (!name.endsWith('.html') && !name.endsWith('.md') && !name.endsWith('.txt')) {
      setFileUploadError('Please upload a valid .html, .md, or .txt email file.')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (text) {
        if (name.endsWith('.html')) {
          onRawHtmlChange(text)
          setCodeMode('html')
        } else {
          if (onRawMarkdownChange) onRawMarkdownChange(text)
          setCodeMode('markdown')
        }
        // Also synthesize into a main text block for visual mode
        const existingStory = blocks.find((b) => b.type === 'text')
        if (existingStory) {
          handleUpdateBlockContent(existingStory.id, text.slice(0, 1500))
        }
      }
    }
    reader.onerror = () => {
      setFileUploadError('Failed to read file contents.')
    }
    reader.readAsText(file)
  }

  // AI Copilot trigger via /api/ai/ollama
  const triggerAiCopilot = async (
    mode: 'generate' | 'rewrite' | 'spintax' | 'callback-cta',
    overridePrompt?: string
  ) => {
    setIsCopilotLoading(true)
    setCopilotResult(null)

    const promptToSend =
      overridePrompt ||
      copilotPrompt ||
      `Cold outreach email targeting tech companies offering phone callback triage for deliverability`

    // Extract current copy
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
          callbackNumber: callbackPhoneSettings.displayFormattedNumber,
        }),
      })

      const data: AiCopilotResponse = await res.json()
      setCopilotResult(data)
    } catch {
      // Offline fallback
      setCopilotResult({
        success: true,
        source: 'mock-fallback',
        model: copilotModel,
        mode,
        offlineNotice:
          'Local Ollama instance was unreachable. Reverted to built-in high-converting callback template.',
        text: `Hi {{firstName}},\n\nWanted to share our latest infrastructure analysis for {{company}}.\n\nOur live dispatch engineering desk is open for immediate triage at ${callbackPhoneSettings.displayFormattedNumber}.\n\nBest,\nAlex`,
      })
    } finally {
      setIsCopilotLoading(false)
    }
  }

  // Apply AI result directly to visual studio blocks
  const applyCopilotResultToBlocks = () => {
    if (!copilotResult?.text) return

    const lines = copilotResult.text.split('\n\n')
    const newBlocks: EmailBlock[] = [
      {
        id: 'b-headline',
        type: 'headline',
        title: 'Executive Hook',
        content: `Direct Technical Note for {{company}}`,
        enabled: true,
        order: 0,
        settings: { fontSize: 'xl', fontWeight: 'bold' },
      },
      {
        id: 'b-story',
        type: 'text',
        title: 'AI Generated Pitch',
        content: copilotResult.text,
        enabled: true,
        order: 1,
        settings: { fontSize: 'base' },
      },
      {
        id: 'b-callback',
        type: 'callback-phone',
        title: 'Priority Inbound Callback Desk',
        content: callbackPhoneSettings.displayFormattedNumber,
        enabled: true,
        order: 2,
      },
      {
        id: 'b-signoff',
        type: 'sign-off',
        title: 'Sign-off',
        content: 'Best regards,\nAlex Vance\nHead of Deliverability | Dispatch',
        enabled: true,
        order: 3,
      },
    ]

    onBlocksChange(newBlocks)
    onRawHtmlChange(
      `<div style="font-family:sans-serif;line-height:1.6;color:#1e293b;">\n` +
        `<p>${copilotResult.text.replace(/\n\n/g, '</p><p>')}</p>\n` +
        `<div style="margin:20px 0;padding:16px;background:#0A041A;color:#fff;border-radius:16px;text-align:center;">\n` +
        `  <strong>Direct Dispatch Line:</strong> <a href="tel:${callbackPhoneSettings.phoneNumber}" style="color:#3382F9;font-size:20px;font-weight:bold;">${callbackPhoneSettings.displayFormattedNumber}</a>\n` +
        `</div>\n</div>`
    )
    setActiveTab('blocks')
  }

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
            <Code className="w-3.5 h-3.5 text-[#6DC786]" />
            <span>Raw Code & Upload</span>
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
            <Sparkles className="w-3.5 h-3.5 text-[#F79009]" />
            <span>AI Copilot (Ollama)</span>
          </button>
        </div>

        {/* Right: Device Preview & Actions */}
        <div className="flex items-center gap-2">
          {/* Sample lead switcher note */}
          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-500 font-medium">
            <span>Previewing as:</span>
            <strong className="text-slate-800">{sampleLead.firstName} @ {sampleLead.company}</strong>
          </div>

          {/* Desktop / Mobile Preview Toggle */}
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
        {/* ================= LEFT COLUMN: WORKSPACE / TABS (7 COLS) ================= */}
        <div className="lg:col-span-6 space-y-4">
          {/* TAB 1: VISUAL BLOCKS */}
          {activeTab === 'blocks' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Email Structure Blocks</h3>
                  <p className="text-xs text-slate-500">
                    Arrange copy blocks. The Callback Phone Banner serves as the central inbound hook.
                  </p>
                </div>

                {/* Add Block Dropdown */}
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
                      {/* Block Header Strip */}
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
                              <span>CENTRAL CTA</span>
                            </span>
                          )}
                        </div>

                        {/* Block Reorder & Toggle Controls */}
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
                              <Eye className="w-3.5 h-3.5 text-[#6DC786]" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {!isCallbackBlock && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block.id)}
                              className="p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete block"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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

          {/* TAB 2: RAW CODE & FILE UPLOAD */}
          {activeTab === 'code' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Direct Code & File Import</h3>
                  <p className="text-xs text-slate-500">
                    Paste raw HTML/Markdown or upload existing templates (.html, .md, .txt).
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs">
                    <button
                      type="button"
                      onClick={() => setCodeMode('html')}
                      className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                        codeMode === 'html' ? 'bg-white text-[#3382F9] shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      HTML
                    </button>
                    <button
                      type="button"
                      onClick={() => setCodeMode('markdown')}
                      className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                        codeMode === 'markdown' ? 'bg-white text-[#3382F9] shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      Markdown
                    </button>
                  </div>
                </div>
              </div>

              {/* Drag and Drop / File Upload Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="p-6 rounded-3xl border-2 border-dashed border-slate-200 hover:border-[#3382F9] bg-slate-50/50 hover:bg-[#3382F9]/5 transition-all text-center cursor-pointer group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.md,.txt"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Upload className="w-6 h-6 text-slate-400 group-hover:text-[#3382F9] mx-auto mb-2 transition-colors" />
                <div className="text-xs font-bold text-slate-700">
                  Click to upload template (.html, .md, .txt)
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Upload existing email drafts to instantly parse and preview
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
                  <span>{codeMode.toUpperCase()} Source</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const content = codeMode === 'html' ? rawHtml : rawMarkdown
                        navigator.clipboard?.writeText(content)
                        setCopiedCode(true)
                        setTimeout(() => setCopiedCode(false), 2000)
                      }}
                      className="hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3 h-3 text-[#6DC786]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={14}
                  value={codeMode === 'html' ? rawHtml : rawMarkdown}
                  onChange={(e) => {
                    if (codeMode === 'html') {
                      onRawHtmlChange(e.target.value)
                    } else if (onRawMarkdownChange) {
                      onRawMarkdownChange(e.target.value)
                    }
                  }}
                  className="w-full p-4 rounded-3xl bg-slate-900 text-emerald-400 font-mono text-xs border border-slate-800 focus:outline-none focus:ring-2 focus:ring-[#3382F9] leading-relaxed shadow-inner"
                  placeholder={
                    codeMode === 'html'
                      ? '<div>Write your custom HTML email here...</div>'
                      : '# Cold Outreach Note\n\nWrite markdown here...'
                  }
                />
              </div>
            </div>
          )}

          {/* TAB 3: AI COPILOT (LOCAL OLLAMA) */}
          {activeTab === 'ai' && (
            <div className="p-5 rounded-3xl bg-[#0A041A] text-white border border-indigo-950/60 shadow-xl space-y-4">
              {/* Ollama Status Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#3382F9]/20 text-[#3382F9] flex items-center justify-center">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span>Local Ollama Copilot</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-[#6DC786]/20 text-[#6DC786] border border-[#6DC786]/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6DC786] animate-pulse" />
                        <span>Ready</span>
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      http://localhost:11434 • Zero cloud data leakage
                    </div>
                  </div>
                </div>

                {/* Model Selector */}
                <select
                  value={copilotModel}
                  onChange={(e) => setCopilotModel(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-white border border-white/20 focus:outline-none focus:border-[#3382F9] cursor-pointer"
                >
                  <option value="llama3.2" className="bg-slate-900 text-white">llama3.2 (Recommended)</option>
                  <option value="mistral:7b" className="bg-slate-900 text-white">mistral:7b</option>
                  <option value="qwen2.5" className="bg-slate-900 text-white">qwen2.5</option>
                  <option value="deepseek-r1" className="bg-slate-900 text-white">deepseek-r1</option>
                </select>
              </div>

              {/* Quick Preset Action Buttons */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-400">One-Click AI Recipes:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('generate')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-[#3382F9]/20 border border-white/10 hover:border-[#3382F9]/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <PhoneCall className="w-3.5 h-3.5 text-[#3382F9]" />
                      <span>Generate Callback Email</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Writes complete telephone callback-centric cold outreach.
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
                      Injects &#123;A|B|C&#125; variants to bypass spam fingerprinters.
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
                      <span>Make More Punchy</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Cuts word count by 40% with executive brevity.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerAiCopilot('callback-cta')}
                    disabled={isCopilotLoading}
                    className="p-2.5 rounded-2xl bg-white/5 hover:bg-purple-500/20 border border-white/10 hover:border-purple-500/50 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                      <span>Callback CTA Variants</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Generates 3 high-converting telephone urgency blocks.
                    </div>
                  </button>
                </div>
              </div>

              {/* Custom Prompt Input */}
              <div className="space-y-1.5 pt-2">
                <label className="text-[11px] font-semibold text-slate-400">
                  Custom Generation Prompt (Optional):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="e.g. Target Series A CTOs needing high-deliverability infrastructure..."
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
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Thinking...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3" />
                        <span>Run</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Result Preview Box */}
              {copilotResult && (
                <div className="mt-4 p-4 rounded-2xl bg-white/5 border border-white/15 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-[#6DC786] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Copilot Output Generated</span>
                    </div>
                    {copilotResult.offlineNotice && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Intelligent Mock Fallback
                      </span>
                    )}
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
                      <span>Apply to Email Builder</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================= RIGHT COLUMN: LIVE DESKTOP / MOBILE PREVIEW (6 COLS) ================= */}
        <div className="lg:col-span-6 sticky top-6">
          <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-md">
            {/* Preview Top Bar */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#6DC786] animate-pulse" />
                <span className="text-xs font-bold text-slate-800">
                  Live Recipient Preview ({previewDevice === 'desktop' ? 'Desktop' : 'Mobile 375px'})
                </span>
              </div>
              <span className="text-[10px] text-slate-400">
                Variables interpolated in real-time
              </span>
            </div>

            {/* Device Wrapper */}
            <div className="flex justify-center bg-slate-100/70 p-4 rounded-2xl border border-slate-200/60 overflow-hidden">
              <div
                className={`transition-all duration-300 bg-white shadow-xl ${
                  previewDevice === 'mobile'
                    ? 'w-[375px] rounded-[36px] border-[6px] border-slate-800 p-4 min-h-[580px]'
                    : 'w-full rounded-2xl border border-slate-200/90 p-6'
                }`}
              >
                {/* Mobile Status Bar Simulation */}
                {previewDevice === 'mobile' && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold px-2 pb-3 mb-3 border-b border-slate-100">
                    <span>9:41 AM</span>
                    <div className="w-16 h-3.5 rounded-full bg-slate-900 mx-auto" />
                    <span>5G 100%</span>
                  </div>
                )}

                {/* Email Client Header Bar */}
                <div className="space-y-1.5 pb-4 mb-4 border-b border-slate-100 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">Subject:</span>
                    <span className="font-bold text-slate-900 truncate max-w-[260px]">
                      {interpolate(subject) || 'Quick question regarding deliverability'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">From:</span>
                    <span className="text-slate-600 font-medium">
                      Alex Vance &lt;alex@{companyName}&gt;
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">To:</span>
                    <span className="text-slate-600 font-medium">
                      {sampleLead.firstName} {sampleLead.lastName} &lt;{sampleLead.email}&gt;
                    </span>
                  </div>
                </div>

                {/* Email Body Rendering */}
                {activeTab === 'code' && rawHtml ? (
                  <div
                    className="prose prose-sm text-xs text-slate-800 max-w-none space-y-3"
                    dangerouslySetInnerHTML={{ __html: interpolate(rawHtml) }}
                  />
                ) : (
                  <div className="space-y-4 text-xs text-slate-800 leading-relaxed">
                    {blocks
                      .filter((b) => b.enabled)
                      .map((block) => {
                        if (block.type === 'headline') {
                          return (
                            <h2
                              key={block.id}
                              className="text-base sm:text-lg font-bold text-slate-900 tracking-tight"
                            >
                              {interpolate(block.content)}
                            </h2>
                          )
                        }

                        if (block.type === 'callback-phone') {
                          return (
                            <div
                              key={block.id}
                              className="my-3 ring-2 ring-[#3382F9]/30 rounded-3xl"
                            >
                              <CallbackPhoneBlock
                                settings={callbackPhoneSettings}
                                isEditable={false}
                                isMobilePreview={previewDevice === 'mobile'}
                              />
                            </div>
                          )
                        }

                        if (block.type === 'value-props') {
                          const props = block.settings?.valueProps || []
                          return (
                            <div key={block.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-150 space-y-2">
                              {block.content && (
                                <div className="font-bold text-slate-900 text-xs">
                                  {interpolate(block.content)}
                                </div>
                              )}
                              <div className="space-y-2">
                                {props.map((p, idx) => (
                                  <div key={idx} className="flex items-start gap-2">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#6DC786] shrink-0 mt-0.5" />
                                    <div>
                                      <div className="font-semibold text-slate-800">{p.title}</div>
                                      <div className="text-[11px] text-slate-500">{p.desc}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )
                        }

                        if (block.type === 'button') {
                          return (
                            <div key={block.id} className="text-center py-2">
                              <a
                                href={block.settings?.buttonUrl || `tel:${callbackPhoneSettings.phoneNumber}`}
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3382F9] text-white font-bold text-xs shadow-md shadow-[#3382F9]/20"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                                <span>{block.settings?.buttonText || block.content}</span>
                              </a>
                            </div>
                          )
                        }

                        if (block.type === 'divider') {
                          return <hr key={block.id} className="border-slate-200 my-2" />
                        }

                        if (block.type === 'sign-off') {
                          return (
                            <div key={block.id} className="pt-2 text-slate-600 whitespace-pre-line text-xs">
                              {interpolate(block.content)}
                            </div>
                          )
                        }

                        // Regular Text Block
                        return (
                          <p key={block.id} className="whitespace-pre-line text-slate-700">
                            {interpolate(block.content)}
                          </p>
                        )
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
