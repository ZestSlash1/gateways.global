'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { simulateMessagePreview } from '../wizard-helpers'
import { fetchDomainSettings, fetchMessageTemplates, insertMessageTemplate, type DomainSettings, type MessageTemplate } from '@/lib/supabase'
import { useCampaignStore } from '@/lib/campaign-store'
import { useModalA11y } from '@/components/ui/modal-trap'
import {
  Sparkles,
  RefreshCw,
  Tag,
  HelpCircle,
  Eye,
  AlertTriangle,
  Code,
  Type,
  Lock,
  Building2,
  MapPin,
  ExternalLink,
  BookmarkPlus,
  FileText,
  Check,
  FolderOpen,
  X,
} from 'lucide-react'

interface MessageStepProps {
  subject: string
  setSubject: (sub: string) => void
  bodyTemplate: string
  setBodyTemplate: (body: string) => void
  headers: string[]
  sampleLead?: Record<string, string>
  validationError?: string
}

const DEFAULT_VARIABLES = ['firstName', 'lastName', 'email', 'company', 'title']

export function MessageStep({
  subject,
  setSubject,
  bodyTemplate,
  setBodyTemplate,
  headers,
  sampleLead,
  validationError,
}: MessageStepProps) {
  const { domain } = useCampaignStore()
  const activeDomain = domain || 'gateways.global'

  const [activeFocus, setActiveFocus] = useState<'subject' | 'body'>('body')
  const [spintaxPreview, setSpintaxPreview] = useState<{ subject: string; body: string }>({
    subject: '',
    body: '',
  })
  const [spinCount, setSpinCount] = useState(0)
  const [domainSettings, setDomainSettings] = useState<DomainSettings | null>(null)

  // Template state
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false)
  const [templateFeedback, setTemplateFeedback] = useState<string | null>(null)

  // Save as template modal state
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false)
  const saveModalRef = useModalA11y<HTMLDivElement>(isSaveModalOpen, () => setIsSaveModalOpen(false))
  const [newTemplateName, setNewTemplateName] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSavingTemplate, setIsSavingTemplate] = useState(false)

  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let mounted = true
    async function loadSettings() {
      try {
        const settings = await fetchDomainSettings(activeDomain)
        if (mounted) {
          setDomainSettings(settings)
        }
      } catch (err) {
        console.error('Error fetching domain settings:', err)
      }
    }
    loadSettings()
    return () => {
      mounted = false
    }
  }, [activeDomain])

  // Fetch templates for active domain
  useEffect(() => {
    let mounted = true
    async function loadTemplates() {
      setIsLoadingTemplates(true)
      try {
        const tmpls = await fetchMessageTemplates(activeDomain)
        if (mounted) {
          setTemplates(tmpls)
        }
      } catch (err) {
        console.error('Error fetching message templates:', err)
      } finally {
        if (mounted) {
          setIsLoadingTemplates(false)
        }
      }
    }
    loadTemplates()
    return () => {
      mounted = false
    }
  }, [activeDomain])

  // Handle template selection
  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId)
    if (!templateId) return

    const selected = templates.find((t) => t.id === templateId)
    if (selected) {
      setSubject(selected.subject)
      setBodyTemplate(selected.body_template)
      setTemplateFeedback(`Template "${selected.name}" loaded`)
      setTimeout(() => {
        setTemplateFeedback(null)
      }, 3500)
    }
  }

  // Handle saving new template
  const handleSaveTemplateSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setSaveError(null)

    const trimmedName = newTemplateName.trim()
    if (!trimmedName) {
      setSaveError('Please provide a name for this template.')
      return
    }

    if (!subject.trim()) {
      setSaveError('Subject cannot be empty.')
      return
    }

    if (!bodyTemplate.trim()) {
      setSaveError('Body cannot be empty.')
      return
    }

    setIsSavingTemplate(true)
    try {
      const res = await insertMessageTemplate({
        domain: activeDomain,
        name: trimmedName,
        subject,
        body_template: bodyTemplate,
      })

      if (res.error || !res.data) {
        setSaveError(res.error?.message || 'Failed to save template.')
        return
      }

      const saved = res.data
      setTemplates((prev) => [saved, ...prev])
      setSelectedTemplateId(saved.id || '')
      setNewTemplateName('')
      setIsSaveModalOpen(false)
      setTemplateFeedback(`Saved "${saved.name}" to templates`)
      setTimeout(() => {
        setTemplateFeedback(null)
      }, 3500)
    } catch (err: any) {
      console.error('Exception saving template:', err)
      setSaveError(err.message || 'An unexpected error occurred.')
    } finally {
      setIsSavingTemplate(false)
    }
  }

  // Determine available variable chips
  const availableVars = headers.length > 0 ? headers : DEFAULT_VARIABLES

  // Reroll spintax simulation
  const handleSpinVariant = useCallback(() => {
    const preview = simulateMessagePreview(subject, bodyTemplate, sampleLead)
    setSpintaxPreview(preview)
    setSpinCount((c) => c + 1)
  }, [subject, bodyTemplate, sampleLead])

  // Update preview automatically when template inputs change
  useEffect(() => {
    handleSpinVariant()
  }, [handleSpinVariant])

  // Insert variable at cursor or append
  const handleInsertVariable = (varName: string) => {
    const token = `{{${varName}}}`

    if (activeFocus === 'subject' && subjectRef.current) {
      const input = subjectRef.current
      const start = input.selectionStart ?? subject.length
      const end = input.selectionEnd ?? subject.length
      const nextVal = subject.substring(0, start) + token + subject.substring(end)
      setSubject(nextVal)

      // Restore focus and cursor position
      setTimeout(() => {
        input.focus()
        input.setSelectionRange(start + token.length, start + token.length)
      }, 0)
    } else {
      const textarea = bodyRef.current
      if (textarea) {
        const start = textarea.selectionStart ?? bodyTemplate.length
        const end = textarea.selectionEnd ?? bodyTemplate.length
        const nextVal = bodyTemplate.substring(0, start) + token + bodyTemplate.substring(end)
        setBodyTemplate(nextVal)

        setTimeout(() => {
          textarea.focus()
          textarea.setSelectionRange(start + token.length, start + token.length)
        }, 0)
      } else {
        setBodyTemplate(bodyTemplate + (bodyTemplate ? ' ' : '') + token)
      }
    }
  }

  // Quick Spintax Insert Helper
  const handleInsertSpintaxSnippet = (snippet: string) => {
    if (activeFocus === 'subject' && subjectRef.current) {
      const input = subjectRef.current
      const start = input.selectionStart ?? subject.length
      const end = input.selectionEnd ?? subject.length
      const nextVal = subject.substring(0, start) + snippet + subject.substring(end)
      setSubject(nextVal)
    } else {
      const textarea = bodyRef.current
      if (textarea) {
        const start = textarea.selectionStart ?? bodyTemplate.length
        const end = textarea.selectionEnd ?? bodyTemplate.length
        const nextVal = bodyTemplate.substring(0, start) + snippet + bodyTemplate.substring(end)
        setBodyTemplate(nextVal)
      } else {
        setBodyTemplate(bodyTemplate + (bodyTemplate ? ' ' : '') + snippet)
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Template Toolbar: Load Template & Save as Template */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 via-indigo-50/30 to-slate-50 border border-slate-200/80 shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs">
              <FolderOpen className="w-3.5 h-3.5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-800 block">Reusable Templates</span>
              <span className="text-[10px] text-slate-500">
                Load proven starter templates or save your high-converting copy
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            {templateFeedback && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg animate-fade-in font-medium">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>{templateFeedback}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setSaveError(null)
                setIsSaveModalOpen(true)
              }}
              data-testid="save-template-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 hover:border-indigo-300 shadow-2xs hover:shadow-xs transition-all cursor-pointer active:scale-95"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Save as template</span>
            </button>
          </div>
        </div>

        {/* Load Template Select Box */}
        <div className="flex items-center gap-2 pt-1">
          <label htmlFor="template-select" className="text-xs font-semibold text-slate-600 shrink-0 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>Load Template:</span>
          </label>
          <div className="relative flex-1">
            <select
              id="template-select"
              data-testid="load-template-select"
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              disabled={isLoadingTemplates}
              className="w-full text-xs font-medium bg-white text-slate-800 border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer shadow-2xs transition-all"
            >
              <option value="">-- Choose a template to load --</option>
              {templates.map((tmpl) => (
                <option key={tmpl.id} value={tmpl.id}>
                  {tmpl.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Save Template Modal / Dialog */}
      {isSaveModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsSaveModalOpen(false)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs animate-fade-in"
        >
          <div
            ref={saveModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-template-modal-title"
            className="w-full max-w-md rounded-2xl bg-white p-4 sm:p-5 border border-slate-200 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs">
                  <BookmarkPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="save-template-modal-title" className="text-sm font-bold text-slate-900">Save as Template</h3>
                  <p className="text-[11px] text-slate-500">Save current subject & body for {activeDomain}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSaveModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplateSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Template Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  data-testid="template-name-input"
                  placeholder="e.g. Cold Inbound Re-engagement"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium text-slate-900"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-600 space-y-1">
                <div className="font-semibold text-slate-700">Preview of content to be saved:</div>
                <div className="truncate"><span className="text-slate-400">Subject:</span> {subject || '(empty)'}</div>
                <div className="line-clamp-2"><span className="text-slate-400">Body:</span> {bodyTemplate || '(empty)'}</div>
              </div>

              {saveError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSaveModalOpen(false)}
                  className="w-full sm:w-auto px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer text-center justify-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-template-submit"
                  disabled={isSavingTemplate}
                  className="w-full sm:w-auto px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50 text-center justify-center"
                >
                  {isSavingTemplate ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Variable Chips Toolbar */}
      <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Tag className="w-3.5 h-3.5 text-indigo-600" />
            <span>Click variable to insert (Target: {activeFocus === 'subject' ? 'Subject' : 'Body'}):</span>
          </div>
          <span className="text-[11px] text-slate-400">Double curly tags: {'{{var}}'}</span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {availableVars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => handleInsertVariable(v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200/80 hover:border-indigo-300 shadow-2xs hover:scale-105 active:scale-95 transition-all cursor-pointer"
            >
              <Code className="w-3 h-3 text-indigo-500" />
              <span>{`{{${v}}}`}</span>
            </button>
          ))}

          <div className="h-4 w-[1px] bg-slate-200 mx-1" />

          {/* Quick Spintax Insert Shortcuts */}
          <button
            type="button"
            onClick={() => handleInsertSpintaxSnippet('{Hi|Hello|Hey}')}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            title="Insert Spintax greeting variant"
          >
            <span>+ {'{Hi|Hello|Hey}'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertSpintaxSnippet('{Quick question|Touching base}')}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            title="Insert Spintax subject variant"
          >
            <span>+ {'{Quick question|Touching base}'}</span>
          </button>
        </div>
      </div>

      {/* Subject Line Input */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Subject Line <span className="text-rose-500">*</span>
          </label>
          <span className="text-[11px] text-slate-400">Supports Spintax & Variables</span>
        </div>
        <input
          ref={subjectRef}
          type="text"
          value={subject}
          onFocus={() => setActiveFocus('subject')}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="e.g. {Quick question|Touching base regarding} {{company}} deliverability"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono text-xs sm:text-sm"
        />
      </div>

      {/* Email Body Textarea */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Email Body <span className="text-rose-500">*</span>
          </label>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>{bodyTemplate.length} characters</span>
            <span>•</span>
            <span>{bodyTemplate.split(/\s+/).filter(Boolean).length} words</span>
          </div>
        </div>
        <textarea
          ref={bodyRef}
          rows={7}
          value={bodyTemplate}
          onFocus={() => setActiveFocus('body')}
          onChange={(e) => setBodyTemplate(e.target.value)}
          placeholder="Hi {{firstName|there}},&#10;&#10;Noticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.&#10;&#10;Best,&#10;Alex&#10;&#10;PS: Reply stop to opt out."
          className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono leading-relaxed"
        />
      </div>

      {/* Locked Compliance Footer Block (CAN-SPAM / Legal Notice) */}
      <div
        data-testid="compliance-footer-block"
        className="p-4 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/50 to-slate-50/70 backdrop-blur-md space-y-2.5 shadow-2xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs">
              <Lock className="w-3.5 h-3.5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 block">
                Locked Compliance Footer Block
              </span>
              <span className="text-[10px] text-slate-500">
                Loaded from domain_settings for {activeDomain}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
            Required by law — cannot be edited here; configure in Domain Settings
          </span>
        </div>

        <div className="p-3 rounded-xl bg-white/90 border border-slate-200/80 text-xs space-y-1.5 text-slate-700">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <span data-testid="footer-business-name">{domainSettings?.business_name || 'Gateways Global Inc.'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-600">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span data-testid="footer-mailing-address">{domainSettings?.mailing_address || '100 Montgomery St, Suite 1500, San Francisco, CA 94104'}</span>
          </div>
          <div className="flex items-center gap-2 text-indigo-600 text-[11px] font-medium pt-0.5">
            <ExternalLink className="w-3 h-3 text-indigo-500" />
            <span data-testid="footer-unsubscribe-url">{domainSettings?.unsubscribe_url || `https://${activeDomain}/unsubscribe`}</span>
          </div>
        </div>
      </div>

      {/* Validation Error Message */}
      {validationError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Spintax & Variable Simulator Box */}
      <div className="space-y-3 p-4 rounded-2xl bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/70 border border-indigo-100 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Eye className="w-3.5 h-3.5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 block">
                Spintax & Variable Simulator
              </span>
              <span className="text-[10px] text-slate-500">
                Live preview resolved with lead sample data
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSpinVariant}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-all duration-150 cursor-pointer active:scale-95"
          >
            <RefreshCw className="w-3 h-3 animate-spin-reverse" />
            <span>Spin Variant #{spinCount + 1}</span>
          </button>
        </div>

        {/* Resolved Preview Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
          <div className="flex items-baseline gap-2 pb-2 border-b border-slate-100">
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] shrink-0">
              Subject:
            </span>
            <span className="font-semibold text-slate-900 truncate">
              {spintaxPreview.subject || (
                <span className="italic text-slate-400 font-normal">
                  (Subject will appear here)
                </span>
              )}
            </span>
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Rendered Body:
            </span>
            <div className="text-slate-800 whitespace-pre-line leading-relaxed font-sans text-xs sm:text-sm bg-slate-50/50 p-3 rounded-lg border border-slate-100">
              {spintaxPreview.body || (
                <span className="italic text-slate-400">
                  (Type an email template above to see the resolved recipient preview)
                </span>
              )}
            </div>
          </div>

          {sampleLead && (
            <div className="text-[10px] text-slate-400 pt-1 flex items-center justify-between">
              <span>
                Lead: <strong className="text-slate-600">{sampleLead.firstName || sampleLead.email || 'Sample Lead'}</strong>
                {sampleLead.company ? ` (${sampleLead.company})` : ''}
              </span>
              <span>Recipient view preview</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
