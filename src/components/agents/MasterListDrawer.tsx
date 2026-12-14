'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  Upload,
  Users,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Rocket,
  FileSpreadsheet,
  Mail,
  FileCode,
  Sparkles,
  Eye,
} from 'lucide-react'
import { useLeadListAudit } from './useLeadListAudit'
import {
  convertNormalTextToHtml,
  extractNormalTextFromHtml,
  formatEmailBodyHtml,
  ensureEmailSignature,
} from '@/lib/mission-template-converter'

interface PlanDot {
  dotId: string
  displayName: string
  email: string
  capacity: { cap: number; dailyCapacity: number; remainingToday: number; rampDay: number }
  selected: boolean
  weight: number
  share: number
  estimatedDays: number | null
}

interface DistributionPlan {
  leadCount: number
  dots: PlanDot[]
  excluded: { dotId: string; displayName: string; email: string; reason: string }[]
  dailyCapacity: number
  estimatedDays: number | null
}

interface LaunchResult {
  launched: { dotId: string; displayName: string; email: string; assigned: number; ownContent: boolean; error?: string }[]
  skippedAllocated: number
  skippedMicrosoft: number
  skippedInvalid: number
  preflight: { sampled: number; predictedBounceRate: number }
}

// Tags the send path fills (blast-worker merge data + the persona fields fleet-distribution adds).
const SUPPORTED_TAGS = [
  'firstName', 'lastName', 'company', 'email', 'phone',
  'sender_name', 'sender_first_name', 'sender_title', 'sender_email', 'signature', 'sender_signature',
  'ai_intro', 'ai_hook', 'UnsubscribeURL',
]
const normTag = (t: string) => t.toLowerCase().replace(/[\s_-]/g, '')
const SUPPORTED = new Set(SUPPORTED_TAGS.map(normTag))
const INSERTABLE_TAGS = ['{{firstName}}', '{{company}}', '{{sender_name}}', '{{sender_title}}', '{{signature}}', '{{ai_intro}}', '{{UnsubscribeURL}}']

const STARTER_NORMAL_TEXT = `Hi {{firstName}},

{{ai_intro}}

[Your one or two line pitch for {{company}} goes here.]

Would a quick call later this week be useful?

Not relevant? Unsubscribe: {{UnsubscribeURL}}`

const STARTER_BODY = `<p>Hi {{firstName}},</p>
<p>{{ai_intro}}</p>
<p>[Your one or two line pitch for {{company}} goes here.]</p>
<p>Would a quick call later this week be useful?</p>
<p>{{signature}}</p>
<p style="font-size:12px;color:#64748b">Not relevant? <a href="{{UnsubscribeURL}}">Unsubscribe</a>.</p>`

const fmtDays = (d: number | null) => (d === null || !Number.isFinite(d) ? '—' : `${d} day${d === 1 ? '' : 's'}`)

export function MasterListDrawer({
  isOpen,
  onClose,
  onLaunched,
}: {
  isOpen: boolean
  onClose: () => void
  onLaunched?: () => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const htmlInputRef = useRef<HTMLInputElement>(null)
  const [leadCount, setLeadCount] = useState(0)
  const leads = useLeadListAudit((assignable) => setLeadCount(assignable))

  const [contentMode, setContentMode] = useState<'shared' | 'own'>('shared')
  const [title, setTitle] = useState('Master list outreach')
  const [subject, setSubject] = useState('')
  const [editorMode, setEditorMode] = useState<'normal' | 'html' | 'preview'>('normal')
  const [normalText, setNormalText] = useState('')
  const [bodyHtml, setBodyHtml] = useState('')
  const [previewDotId, setPreviewDotId] = useState<string | null>(null)
  const [aiFallbackText, setAiFallbackText] = useState('I came across your profile and wanted to connect directly.')

  const [plan, setPlan] = useState<DistributionPlan | null>(null)
  const [planError, setPlanError] = useState<string | null>(null)
  const [planning, setPlanning] = useState(false)
  // null = every Dot that can send; otherwise the operator's pick.
  const [selectedDotIds, setSelectedDotIds] = useState<string[] | null>(null)
  const [showExcluded, setShowExcluded] = useState(false)

  const [confirming, setConfirming] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const [result, setResult] = useState<LaunchResult | null>(null)

  useEffect(() => {
    if (!isOpen) return
    leads.reset()
    setLeadCount(0)
    setPlan(null)
    setPlanError(null)
    setSelectedDotIds(null)
    setConfirming(false)
    setLaunchError(null)
    setResult(null)
    setEditorMode('normal')
    setNormalText('')
    setBodyHtml('')
    setPreviewDotId(null)

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const assignableCount = leads.assignableContacts.length
  const effectiveCount = Math.min(leadCount, assignableCount)

  // Re-plan whenever the count or the Dot selection changes (debounced).
  useEffect(() => {
    if (!isOpen || leads.busy || effectiveCount <= 0) {
      setPlan(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      setPlanning(true)
      setPlanError(null)
      try {
        const res = await fetch('/api/fleet/distribute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'plan', leadCount: effectiveCount, dotIds: selectedDotIds ?? undefined }),
        })
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`)
        if (!cancelled) setPlan(json.plan)
      } catch (err) {
        if (!cancelled) setPlanError(err instanceof Error ? err.message : String(err))
      } finally {
        if (!cancelled) setPlanning(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isOpen, leads.busy, effectiveCount, selectedDotIds])

  if (!isOpen) return null

  const activeContent = bodyHtml || normalText
  const usedTags = Array.from(`${subject} ${activeContent}`.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)).map((m) => m[1])
  const unknownTags = Array.from(new Set(usedTags.filter((t) => !SUPPORTED.has(normTag(t)))))
  const hasPlaceholder = /\[Your [^\]]*\]/i.test(activeContent)
  const plannedDots = plan ? [...plan.dots].sort((a, b) => b.share - a.share) : []
  const launchingDots = plannedDots.filter((d) => d.selected && d.share > 0)
  const excludedByReason = new Map<string, string[]>()
  for (const e of plan?.excluded ?? []) excludedByReason.set(e.reason, [...(excludedByReason.get(e.reason) ?? []), e.displayName])
  const weekOfCapacity = plan ? plan.dailyCapacity * 5 : 0

  const canLaunch =
    !leads.busy && !planning && !launching && effectiveCount > 0 && launchingDots.length > 0 &&
    subject.trim().length > 0 && (bodyHtml.trim().length > 0 || normalText.trim().length > 0) && !hasPlaceholder

  const toggleDot = (dotId: string) => {
    const current = selectedDotIds ?? (plan?.dots ?? []).map((d) => d.dotId)
    setSelectedDotIds(current.includes(dotId) ? current.filter((id) => id !== dotId) : [...current, dotId])
    setConfirming(false)
  }

  const handleLaunch = async () => {
    setLaunching(true)
    setLaunchError(null)
    try {
      const finalBodyHtml = formatEmailBodyHtml(bodyHtml || normalText)
      const res = await fetch('/api/fleet/distribute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'launch',
          title,
          dotIds: launchingDots.map((d) => d.dotId),
          content: { mode: contentMode, subject, bodyHtml: finalBodyHtml, aiFallbackText },
          leads: leads.assignableContacts.slice(0, effectiveCount).map((c) => ({
            email: c.email,
            firstName: c.firstName,
            lastName: c.lastName,
            company: c.company,
          })),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`)
      setResult(json)
      onLaunched?.()
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : String(err))
    } finally {
      setLaunching(false)
      setConfirming(false)
    }
  }

  const handleNormalTextChange = (text: string) => {
    setNormalText(text)
    setBodyHtml(formatEmailBodyHtml(text))
  }

  const handleRawHtmlChange = (html: string) => {
    setBodyHtml(html)
  }

  const switchEditorMode = (newMode: 'normal' | 'html' | 'preview') => {
    if (newMode === 'html' && editorMode === 'normal') {
      const formatted = formatEmailBodyHtml(normalText)
      setBodyHtml(formatted)
    } else if (newMode === 'normal' && editorMode === 'html') {
      const extracted = extractNormalTextFromHtml(bodyHtml)
      if (extracted) {
        setNormalText(extracted)
      } else {
        setNormalText(bodyHtml)
      }
    }
    setEditorMode(newMode)
  }

  const insertTag = (tag: string) => {
    if (editorMode === 'normal') {
      const nextText = normalText ? `${normalText} ${tag}` : tag
      setNormalText(nextText)
      setBodyHtml(formatEmailBodyHtml(nextText))
    } else {
      setBodyHtml((b) => b + tag)
    }
  }

  const loadHtmlFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result
      if (typeof text === 'string' && text.trim()) {
        const withSig = ensureEmailSignature(text)
        setBodyHtml(withSig)
        const extracted = extractNormalTextFromHtml(withSig)
        setNormalText(extracted || text)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  // Preview setup for multi-Dot personas
  const previewDotsList = launchingDots.length > 0 ? launchingDots : (plannedDots.length > 0 ? plannedDots : [])
  const activePreviewDot = previewDotsList.find((d) => d.dotId === previewDotId) || previewDotsList[0] || {
    dotId: 'dot-sample',
    displayName: 'Dot 1 (Assigned Persona)',
    email: 'outreach@gateways.global',
  }

  const previewProspect = {
    firstName: 'Alex',
    lastName: 'Mercer',
    company: 'Stripe',
  }

  const activeContentForPreview = formatEmailBodyHtml(bodyHtml || normalText)
  const dotSignaturePreview = `<div style="margin-top: 20px; border-top: 1px solid #e2e8f0; padding-top: 14px; font-family: sans-serif; font-size: 13px; color: #334155;">
    Best regards,<br>
    <b>${activePreviewDot.displayName}</b><br>
    <span style="color: #64748b; font-size: 12px;">Outreach Specialist · gateways.global</span>
  </div>`

  const renderedPreviewHtml = activeContentForPreview
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewProspect.firstName)
    .replace(/\{\{\s*first_name\s*\}\}/gi, previewProspect.firstName)
    .replace(/\{\{\s*lastName\s*\}\}/gi, previewProspect.lastName)
    .replace(/\{\{\s*company\s*\}\}/gi, previewProspect.company)
    .replace(/\{\{\s*(ai_intro|ai_hook)\s*\}\}/gi, aiFallbackText)
    .replace(/\{\{\s*sender_name\s*\}\}/gi, activePreviewDot.displayName)
    .replace(/\{\{\s*sender_first_name\s*\}\}/gi, activePreviewDot.displayName.split(/\s+/)[0] || activePreviewDot.displayName)
    .replace(/\{\{\s*sender_title\s*\}\}/gi, 'Outreach Specialist')
    .replace(/\{\{\s*sender_email\s*\}\}/gi, activePreviewDot.email)
    .replace(/\{\{\s*(signature|sender_signature)\s*\}\}/gi, dotSignaturePreview)
    .replace(/\{\{\s*UnsubscribeURL\s*\}\}/gi, '#')

  const renderedPreviewSubject = (subject || '')
    .replace(/\{\{\s*firstName\s*\}\}/gi, previewProspect.firstName)
    .replace(/\{\{\s*company\s*\}\}/gi, previewProspect.company)


  const pr = leads.parseResult
  const section = 'p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3'
  const label = 'text-xs font-semibold text-slate-800 flex items-center gap-1.5'
  const input = 'w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500'

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-3xl bg-white text-slate-900 h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-700" />
              Distribute Master List
            </h2>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Upload one list. The Dots that can send today split it by their real sending capacity, then each one starts its own campaign.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {result ? (
            /* Launch result */
            <div className={section}>
              <div className="flex items-center gap-2 text-sm font-semibold text-success-strong">
                <CheckCircle2 className="h-4 w-4" />
                Launched {result.launched.filter((d) => d.assigned > 0).length} Dots,{' '}
                {result.launched.reduce((n, d) => n + d.assigned, 0).toLocaleString()} leads queued
              </div>
              <p className="text-[11px] text-slate-600">
                Each Dot sends inside the US-weekday send window under its warmup cap; the backlog drips out over the following days.
                Track progress on the Campaigns page. List sample: {result.preflight.sampled} checked, predicted bounce rate{' '}
                {(result.preflight.predictedBounceRate * 100).toFixed(1)}%.
              </p>
              {(result.skippedAllocated > 0 || result.skippedMicrosoft > 0 || result.skippedInvalid > 0) && (
                <ul className="text-[11px] text-slate-600 list-disc pl-4 space-y-0.5">
                  {result.skippedAllocated > 0 && <li>{result.skippedAllocated.toLocaleString()} skipped: already with another Dot.</li>}
                  {result.skippedMicrosoft > 0 && (
                    <li>{result.skippedMicrosoft.toLocaleString()} Outlook/Hotmail/Live addresses skipped: Microsoft silently drops this server&apos;s mail.</li>
                  )}
                  {result.skippedInvalid > 0 && <li>{result.skippedInvalid.toLocaleString()} skipped: failed the mailbox check in the list sample.</li>}
                </ul>
              )}
              <table className="w-full text-xs">
                <tbody>
                  {result.launched.map((d) => (
                    <tr key={d.dotId} className="border-t border-slate-200">
                      <td className="py-1.5 font-medium">{d.displayName}</td>
                      <td className="py-1.5 font-mono text-[11px] text-slate-600">{d.email}</td>
                      <td className="py-1.5 text-right">
                        {d.error ? (
                          <span className="text-danger-strong">Not launched: {d.error}</span>
                        ) : (
                          <span className="text-success-strong font-mono">{d.assigned.toLocaleString()} leads{d.ownContent ? ' · own message' : ''}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              {/* 1. Lead list */}
              <div className={section}>
                <div className="flex items-center justify-between">
                  <span className={label}>
                    <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-700" />
                    1. Master lead list
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-semibold px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {leads.file ? 'Choose different file' : 'Upload list (.xlsx, .csv)'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) leads.process(f)
                      e.target.value = ''
                    }}
                  />
                </div>

                {leads.file && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-success-strong truncate">{leads.file.name}</span>
                    {leads.availableSheets.length > 1 && (
                      <select
                        value={leads.selectedSheet}
                        onChange={(e) => leads.changeSheet(e.target.value)}
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {leads.availableSheets.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} ({s.rowCount.toLocaleString()} rows)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {leads.busy && (
                  <div className="flex items-center gap-2 text-xs text-indigo-700">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {leads.isProcessing
                      ? 'Parsing spreadsheet rows...'
                      : leads.isCheckingAllocation
                      ? 'Checking which leads other Dots already have...'
                      : leads.auditProgress && leads.auditProgress.total > 0
                      ? `Auditing domains & mail servers (${leads.auditProgress.completed} of ${leads.auditProgress.total})...`
                      : 'Auditing domains & mail servers...'}
                  </div>
                )}

                {leads.auditError && (
                  <p className="text-[11px] text-warning-strong">Domain audit notice ({leads.auditError}): showing syntax and duplicate results only.</p>
                )}
                {leads.allocationError && (
                  <p className="text-[11px] text-warning-strong">
                    Couldn&apos;t check which leads other Dots already have ({leads.allocationError}). Launch still skips them server-side.
                  </p>
                )}

                {pr && !leads.isProcessing && (
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    {[
                      ['Clean', leads.cleanContacts.length, 'text-success-strong'],
                      ['Invalid syntax', pr.invalidSyntax, 'text-danger-strong'],
                      ['Duplicates', pr.duplicates, 'text-warning-strong'],
                      ['Typo domain', pr.likelyTypoDomain, 'text-warning-strong'],
                      ['No mail server', pr.noMailServer, 'text-danger-strong'],
                      ['Suppressed', pr.alreadySuppressed, 'text-danger-strong'],
                    ].map(([name, n, color]) => (
                      <div key={name as string} className="p-2 rounded-lg bg-white border border-slate-200">
                        <div className={`text-base font-bold ${color}`}>{(n as number).toLocaleString()}</div>
                        <div className="text-slate-600">{name}</div>
                      </div>
                    ))}
                  </div>
                )}

                {leads.allocatedInFile > 0 && (
                  <p className="text-[11px] text-indigo-800">
                    <b>{leads.allocatedInFile.toLocaleString()}</b> leads in this list already belong to other Dots (
                    {Array.from(leads.allocatedByDot, ([name, n]) => `${name}: ${n.toLocaleString()}`).join(', ')}) and will be skipped.
                  </p>
                )}

                {!leads.busy && assignableCount > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-700">Leads to distribute now</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={assignableCount}
                          value={leadCount}
                          onChange={(e) => setLeadCount(Math.max(1, Math.min(assignableCount, Number(e.target.value) || 1)))}
                          className="w-24 text-right font-mono font-bold text-xs px-2.5 py-1 bg-white border border-indigo-200 rounded-lg text-success-strong"
                        />
                        <span className="text-[11px] text-slate-600">/ {assignableCount.toLocaleString()} unassigned</span>
                      </div>
                    </div>
                    {plan && plan.dailyCapacity > 0 && (
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="text-slate-600">Preset:</span>
                        {[
                          ['1 week of sending', weekOfCapacity],
                          ['2 weeks', weekOfCapacity * 2],
                          ['All unassigned', assignableCount],
                        ].map(([name, n]) => (
                          <button
                            key={name as string}
                            type="button"
                            onClick={() => setLeadCount(Math.max(1, Math.min(assignableCount, n as number)))}
                            className="font-mono px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                          >
                            {name} ({Math.min(assignableCount, n as number).toLocaleString()})
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-[10px] text-slate-600">
                      Leads you don&apos;t distribute stay unassigned, ready for Dots that come online later (for example when a resting domain resumes).
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Message */}
              <div className={section}>
                <div className="flex items-center justify-between">
                  <span className={label}>
                    <Mail className="h-3.5 w-3.5 text-indigo-700" />
                    2. Message
                  </span>
                </div>

                {/* Seamless automated signature visual indicator */}
                <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-indigo-50/80 border border-indigo-200/80 text-xs text-indigo-900">
                  <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span>
                    <b>Seamless signature generation:</b> Every Dot automatically signs with its assigned persona name (e.g. {'{{sender_name}}'} / {'{{signature}}'}).
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {([
                    ['shared', 'One message for every Dot', 'Written once; each Dot still signs as itself via {{sender_name}} / {{signature}}.'],
                    ['own', "Each Dot's own message", "Uses each Dot's latest mission message; Dots without one use the message below."],
                  ] as const).map(([mode, name, hint]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setContentMode(mode)}
                      className={`text-left p-3 rounded-lg border cursor-pointer transition ${
                        contentMode === mode ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-semibold">{name}</div>
                      <div className="text-[10px] text-slate-600 mt-0.5">{hint}</div>
                    </button>
                  ))}
                </div>

                <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Campaign name (shown on the Campaigns page)" />
                <input className={input} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject line, e.g. Quick question, {{firstName}}" />

                {/* Editor Mode Tabs & Actions */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => switchEditorMode('normal')}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition ${
                        editorMode === 'normal' ? 'bg-white shadow-xs text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Normal text
                    </button>
                    <button
                      type="button"
                      onClick={() => switchEditorMode('html')}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition ${
                        editorMode === 'html' ? 'bg-white shadow-xs text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Raw HTML
                    </button>
                    <button
                      type="button"
                      onClick={() => switchEditorMode('preview')}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition flex items-center gap-1.5 ${
                        editorMode === 'preview' ? 'bg-white shadow-xs text-indigo-700 font-semibold' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Live preview
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {!((editorMode === 'normal' ? normalText : bodyHtml).trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setNormalText(STARTER_NORMAL_TEXT)
                          setBodyHtml(convertNormalTextToHtml(STARTER_NORMAL_TEXT))
                        }}
                        className="text-[10px] text-indigo-700 hover:underline cursor-pointer"
                      >
                        Use starter template
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => htmlInputRef.current?.click()}
                      className="text-[10px] text-indigo-700 hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <FileCode className="h-3 w-3" />
                      Load HTML file
                    </button>
                    <input ref={htmlInputRef} type="file" accept=".html,.htm,.txt" className="hidden" onChange={loadHtmlFile} />
                  </div>
                </div>

                {editorMode !== 'preview' && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-slate-500 font-medium">Insert tag:</span>
                    {INSERTABLE_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => insertTag(tag)}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}

                {editorMode === 'normal' && (
                  <textarea
                    className={`${input} font-sans h-48 leading-relaxed`}
                    value={normalText}
                    onChange={(e) => handleNormalTextChange(e.target.value)}
                    placeholder="Type or paste plain text here. Blank lines between paragraphs format automatically into clean email HTML, and your Dot's persona signature is automatically appended."
                  />
                )}

                {editorMode === 'html' && (
                  <textarea
                    className={`${input} font-mono h-48`}
                    value={bodyHtml}
                    onChange={(e) => handleRawHtmlChange(e.target.value)}
                    placeholder="Raw HTML email template"
                  />
                )}

                {editorMode === 'preview' && (
                  <div className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-xs space-y-0">
                    <div className="bg-slate-100/90 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 font-medium">Preview as:</span>
                        <span className="font-semibold text-slate-900">{activePreviewDot.displayName}</span>
                        <span className="font-mono text-[11px] text-slate-500">&lt;{activePreviewDot.email}&gt;</span>
                      </div>
                      {previewDotsList.length > 1 && (
                        <select
                          value={activePreviewDot.dotId}
                          onChange={(e) => setPreviewDotId(e.target.value)}
                          className="px-2 py-0.5 text-xs bg-white border border-slate-300 rounded text-slate-700"
                        >
                          {previewDotsList.map((d) => (
                            <option key={d.dotId} value={d.dotId}>
                              {d.displayName} ({d.email})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-xs flex items-center gap-2">
                      <span className="text-slate-500 font-medium">Subject:</span>
                      <span className="font-medium text-slate-800">{renderedPreviewSubject || '(No subject)'}</span>
                    </div>
                    <div
                      className="p-4 text-xs text-slate-800 max-h-72 overflow-y-auto leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
                    />
                    <div className="px-3 py-2 bg-emerald-50/80 border-t border-emerald-100 text-[11px] text-emerald-800 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        Preview as {activePreviewDot.displayName}: Best regards, {activePreviewDot.displayName}...
                      </span>
                      <span className="text-slate-500">Auto-generated persona signature per Dot</span>
                    </div>
                  </div>
                )}

                <input
                  className={input}
                  value={aiFallbackText}
                  onChange={(e) => setAiFallbackText(e.target.value)}
                  placeholder="Line used for {{ai_intro}}"
                />
                {hasPlaceholder && <p className="text-[11px] text-warning-strong">Replace the [Your ...] placeholder in the message before launching.</p>}
                {unknownTags.length > 0 && (
                  <p className="text-[11px] text-warning-strong">
                    These tags have no value at send time and will come out blank: {unknownTags.map((t) => `{{${t}}}`).join(', ')}
                  </p>
                )}
                {!/unsubscribe/i.test(bodyHtml || normalText) && (bodyHtml || normalText).trim() && (
                  <p className="text-[11px] text-slate-600">
                    Tip: add a visible {'{{UnsubscribeURL}}'} link. One-click unsubscribe headers are added either way.
                  </p>
                )}
              </div>

              {/* 3. Distribution plan */}
              <div className={section}>
                <span className={label}>
                  <Users className="h-3.5 w-3.5 text-indigo-700" />
                  3. Distribution plan
                  {planning && <Loader2 className="h-3 w-3 animate-spin text-indigo-700" />}
                </span>
                {!plan && !planError && <p className="text-[11px] text-slate-600">Upload a list to see how it splits across the Dots.</p>}
                {planError && <p className="text-[11px] text-danger-strong">Couldn&apos;t build the plan: {planError}</p>}
                {plan && (
                  <>
                    <p className="text-xs text-slate-700">
                      <b className="text-success-strong">{plan.leadCount.toLocaleString()}</b> leads across{' '}
                      <b>{launchingDots.length}</b> Dots · <b>{plan.dailyCapacity}</b> emails per sending day combined · about{' '}
                      <b>{fmtDays(plan.estimatedDays)}</b> to finish (sends run on US weekdays only).
                    </p>
                    {plannedDots.length === 0 ? (
                      <p className="text-[11px] text-danger-strong">No Dot can send cold mail right now; see the reasons below.</p>
                    ) : (
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-[10px] text-slate-600 text-left">
                            <th className="py-1 w-6" />
                            <th className="py-1">Dot</th>
                            <th className="py-1">Mailbox</th>
                            <th className="py-1 text-right">Per day</th>
                            <th className="py-1 text-right">Leads</th>
                            <th className="py-1 text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {plannedDots.map((d) => (
                            <tr key={d.dotId} className={`border-t border-slate-200 ${d.selected ? '' : 'opacity-50'}`}>
                              <td className="py-1.5">
                                <input type="checkbox" checked={d.selected} onChange={() => toggleDot(d.dotId)} aria-label={`Include ${d.displayName}`} />
                              </td>
                              <td className="py-1.5 font-medium">{d.displayName}</td>
                              <td className="py-1.5 font-mono text-[11px] text-slate-600">{d.email}</td>
                              <td className="py-1.5 text-right font-mono" title={`Warmup day ${d.capacity.rampDay}; ${d.capacity.remainingToday} left today`}>
                                {d.capacity.dailyCapacity}
                              </td>
                              <td className="py-1.5 text-right font-mono font-bold text-success-strong">{d.share.toLocaleString()}</td>
                              <td className="py-1.5 text-right text-slate-600">{d.selected ? fmtDays(d.estimatedDays) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {plan.excluded.length > 0 && (
                      <div className="text-[11px]">
                        <button type="button" onClick={() => setShowExcluded((s) => !s)} className="text-slate-600 hover:text-slate-800 cursor-pointer">
                          {showExcluded ? '▾' : '▸'} {plan.excluded.length} Dots can&apos;t send right now
                        </button>
                        {showExcluded && (
                          <ul className="mt-1.5 space-y-1 pl-3">
                            {Array.from(excludedByReason, ([reason, names]) => (
                              <li key={reason} className="text-slate-600">
                                <span className="text-slate-700">{reason}</span> ({names.length}): {names.join(', ')}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2">
          {launchError && (
            <div className="p-2.5 rounded-lg bg-danger-subtle border border-danger/30 text-xs text-danger-strong flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {launchError}
            </div>
          )}
          {launching && (
            <p className="text-[11px] text-indigo-700 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Running the spam check and verifying a sample of the list with the mailbox checker (about 1–2 minutes)...
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="text-xs px-4 py-2 text-slate-600 hover:text-slate-900 cursor-pointer">
              {result ? 'Done' : 'Cancel'}
            </button>
            {!result &&
              (confirming ? (
                <>
                  <span className="text-[11px] text-warning-strong">
                    This starts real sends from {launchingDots.length} mailboxes.
                  </span>
                  <button
                    type="button"
                    onClick={handleLaunch}
                    disabled={!canLaunch}
                    className="text-xs font-semibold px-4 py-2.5 bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    Confirm launch
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!canLaunch}
                  className="text-xs font-semibold px-4 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  Launch {launchingDots.length} Dots ({(plan?.leadCount ?? 0).toLocaleString()} leads)
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  )
}
