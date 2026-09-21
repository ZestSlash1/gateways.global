'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useCampaignStore } from '@/lib/campaign-store'
import { useBlastDraftStore } from '@/lib/blast-draft-store'
import { insertAuditLog, insertLeadRows } from '@/lib/supabase'
import {
  Step1CampaignType,
} from '@/components/campaigns/wizard/Step1CampaignType'
import {
  Step2AudienceSetup,
} from '@/components/campaigns/wizard/Step2AudienceSetup'
import {
  Step3ContentStudio,
} from '@/components/campaigns/wizard/Step3ContentStudio'
import {
  Step4ReviewSchedule,
} from '@/components/campaigns/wizard/Step4ReviewSchedule'
import {
  INITIAL_EMAIL_BLOCKS,
} from '@/components/campaigns/EmailContentStudio'
import {
  DEFAULT_CALLBACK_SETTINGS,
} from '@/components/campaigns/CallbackPhoneBlock'
import type {
  CampaignType,
  EmailBlock,
  CallbackPhoneSettings,
  CampaignThrottlingSettings,
} from '@/lib/types/campaign-types'
import type { ParsedLeadsResult } from '@/lib/blast-utils'
import type { SuppressedRecipient } from '@/lib/suppression'
import {
  PhoneCall,
  Users,
  Mail,
  Rocket,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  RotateCcw,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'

const STEP_DEFINITIONS = [
  { step: 1, title: 'Campaign Type', icon: PhoneCall, desc: 'Strategy & Direct Goal' },
  { step: 2, title: 'Audience Setup', icon: Users, desc: 'Segments & CSV Fleet' },
  { step: 3, title: 'Content Studio', icon: Mail, desc: 'Callback Phone Copy & AI' },
  { step: 4, title: 'Review & Schedule', icon: Rocket, desc: 'Jitter Throttling & Launch' },
] as const

// The wizard previously lived only in React state, with no persistence at
// all -- a reload for any reason (an expired session, an accidental
// refresh, a tab crash) silently reset every field back to its hardcoded
// sample default, including a fully-composed email whose real content had
// already been uploaded. This mirrors it to localStorage so that can't
// happen quietly: whatever's on screen is what gets sent.
const WIZARD_DRAFT_STORAGE_KEY = 'conduit_campaign_wizard_draft_v1'

interface WizardDraft {
  campaignType?: CampaignType
  campaignName?: string
  campaignGoal?: string
  targetSegment?: string
  rawCsv?: string
  subject?: string
  blocks?: EmailBlock[]
  rawHtml?: string
  rawMarkdown?: string
  callbackPhoneSettings?: CallbackPhoneSettings
  throttling?: CampaignThrottlingSettings
  scheduleType?: 'now' | 'scheduled'
  scheduledDate?: string
  scheduledTime?: string
}

function loadWizardDraft(): WizardDraft {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(WIZARD_DRAFT_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as WizardDraft) : {}
  } catch {
    return {}
  }
}

function clearWizardDraft() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY)
  } catch {
    // Ignore storage failures (private browsing, quota, etc.)
  }
}

export default function NewCampaignPage() {
  const router = useRouter()
  const { domain, createCampaign, fireBlast, mailboxes, sendTestEmail, loadRealData } =
    useCampaignStore()
  const activeDomain = domain || 'gateways.global'
  const draftStore = useBlastDraftStore()

  // Read once on mount (lazy useState initializer) so every field below can
  // fall back to its persisted value instead of the hardcoded sample.
  const [draft] = useState<WizardDraft>(loadWizardDraft)

  // Wizard Navigation State
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1)
  const [stepError, setStepError] = useState<string | null>(null)
  const [isLaunching, setIsLaunching] = useState(false)

  // Replace the store's mock mailbox/stats defaults with real data from
  // Supabase, since this wizard is reachable directly without visiting the
  // dashboard home page first (the only other place that calls this).
  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  // Step 1 State: Campaign Type & Objective
  const [campaignType, setCampaignType] = useState<CampaignType>(draft.campaignType ?? 'inbound-callback')
  const [campaignName, setCampaignName] = useState(draft.campaignName ?? 'Q3 Inbound Callback Outreach')
  const [campaignGoal, setCampaignGoal] = useState(
    draft.campaignGoal ?? 'Drive 50+ live phone consultations with tech leaders'
  )

  // Step 2 State: Audience Setup
  const [targetSegment, setTargetSegment] = useState(draft.targetSegment ?? '')
  const [rawCsv, setRawCsv] = useState(
    draft.rawCsv ??
      (`email,firstName,lastName,company,title,phone\n` +
        `alex.m@stripe-demo.io,Alex,Morgan,Stripe Ecosystem,Head of Growth,+14155550111\n` +
        `sarah.k@vanguardtech.co,Sarah,Kim,Vanguard Tech,VP Engineering,+14155550122\n` +
        `marcus.b@linear-dev.app,Marcus,Bell,Linear Labs,CTO,+14155550133\n` +
        `elena.r@acmecorp.net,Elena,Rostova,Acme Corp,Director of Ops,+14155550144\n` +
        `dave.p@hypergrowth.org,Dave,Parker,HyperGrowth,Founder & CEO,+14155550155`)
  )
  const [parsedData, setParsedData] = useState<ParsedLeadsResult>({
    headers: ['email', 'firstName', 'lastName', 'company', 'title', 'phone'],
    leads: [
      { email: 'alex.m@stripe-demo.io', firstName: 'Alex', lastName: 'Morgan', company: 'Stripe Ecosystem', title: 'Head of Growth', phone: '+14155550111' },
      { email: 'sarah.k@vanguardtech.co', firstName: 'Sarah', lastName: 'Kim', company: 'Vanguard Tech', title: 'VP Engineering', phone: '+14155550122' },
      { email: 'marcus.b@linear-dev.app', firstName: 'Marcus', lastName: 'Bell', company: 'Linear Labs', title: 'CTO', phone: '+14155550133' },
      { email: 'elena.r@acmecorp.net', firstName: 'Elena', lastName: 'Rostova', company: 'Acme Corp', title: 'Director of Ops', phone: '+14155550144' },
      { email: 'dave.p@hypergrowth.org', firstName: 'Dave', lastName: 'Parker', company: 'HyperGrowth', title: 'Founder & CEO', phone: '+14155550155' },
    ],
    invalidCount: 0,
  })
  const [sendableEmails, setSendableEmails] = useState<string[]>([
    'alex.m@stripe-demo.io',
    'sarah.k@vanguardtech.co',
    'marcus.b@linear-dev.app',
    'elena.r@acmecorp.net',
    'dave.p@hypergrowth.org',
  ])
  const [suppressedRecipients, setSuppressedRecipients] = useState<SuppressedRecipient[]>([])

  // Stable identity: Step2AudienceSetup's suppression-check effect depends on
  // this callback, and an inline arrow function here would get a new identity
  // on every render (e.g. right after setParsedData fires), re-triggering and
  // cancelling that effect before it can finish processing a large lead list.
  const setSuppressionResults = useCallback(
    (sendable: string[], suppressed: SuppressedRecipient[]) => {
      setSendableEmails(sendable)
      setSuppressedRecipients(suppressed)
    },
    []
  )

  // Step 3 State: Email Content Studio
  const [subject, setSubject] = useState(
    draft.subject ?? '{Quick call regarding|Direct question on} {{company}} deliverability'
  )
  const [blocks, setBlocks] = useState<EmailBlock[]>(draft.blocks ?? INITIAL_EMAIL_BLOCKS)
  const [rawHtml, setRawHtml] = useState(
    draft.rawHtml ??
      (`<div style="font-family:sans-serif;line-height:1.6;color:#0f172a;max-width:600px;margin:auto;">\n` +
        `  <h2>Scaling Outbound Infrastructure for {{company}}</h2>\n` +
        `  <p>Hi {{firstName}}, noticed {{company}} is ramping email operations. We route through dedicated gateways to ensure 99.2% inbox placement.</p>\n` +
        `  <div style="background:#0A041A;color:#fff;padding:20px;border-radius:16px;text-align:center;margin:20px 0;">\n` +
        `    <p style="margin:0 0 8px 0;font-size:12px;color:#6DC786;">🟢 Live Dispatchers Available (9 AM - 6 PM EST)</p>\n` +
        `    <a href="tel:+18005550199" style="font-size:24px;font-weight:bold;color:#fff;text-decoration:none;">+1 (800) 555-0199</a>\n` +
        `    <div style="margin-top:12px;"><a href="tel:+18005550199" style="background:#3382F9;color:#fff;padding:10px 24px;border-radius:12px;text-decoration:none;font-weight:bold;display:inline-block;">Call Live Dispatcher</a></div>\n` +
        `  </div>\n` +
        `  <p>Best regards,<br/>Alex Vance<br/>Dispatch Infrastructure</p>\n` +
        `</div>`)
  )
  const [rawMarkdown, setRawMarkdown] = useState(draft.rawMarkdown ?? '')
  const [callbackPhoneSettings, setCallbackPhoneSettings] = useState<CallbackPhoneSettings>(
    draft.callbackPhoneSettings ?? DEFAULT_CALLBACK_SETTINGS
  )

  // Step 4 State: Throttling & Schedule
  const [throttling, setThrottling] = useState<CampaignThrottlingSettings>(
    draft.throttling ?? {
      minDelaySeconds: 20,
      maxDelaySeconds: 45,
      maxPerHour: 180,
      // Left empty on purpose: populated from real mailboxes once loadRealData
      // resolves (see the sync effect below), instead of pre-selecting demo
      // addresses that may not correspond to any actual sending mailbox.
      selectedMailboxes: [],
    }
  )
  const [scheduleType, setScheduleType] = useState<'now' | 'scheduled'>(draft.scheduleType ?? 'now')
  const [scheduledDate, setScheduledDate] = useState(draft.scheduledDate ?? '')
  const [scheduledTime, setScheduledTime] = useState(draft.scheduledTime ?? '09:00')

  // Keep mailboxes synchronized if store updates. The store starts out
  // holding mock mailboxes and swaps in real ones once loadRealData()
  // resolves (see the effect above) -- so a guard that only auto-selects
  // when nothing is selected yet would lock in the mock set forever, since
  // it fires on the mock data first and never re-runs once real data
  // arrives. Instead, drop any selected email that no longer exists in the
  // current mailbox list, and only fall back to "select everything
  // non-paused" once nothing valid remains selected (first load, or the
  // whole previous set just got replaced).
  useEffect(() => {
    if (mailboxes.length === 0) return
    setThrottling((prev) => {
      const validEmails = new Set(mailboxes.map((m) => m.email))
      const stillValid = prev.selectedMailboxes.filter((email) => validEmails.has(email))

      if (stillValid.length > 0) {
        if (stillValid.length === prev.selectedMailboxes.length) return prev
        return { ...prev, selectedMailboxes: stillValid }
      }

      return {
        ...prev,
        selectedMailboxes: mailboxes.filter((m) => m.status !== 'paused').map((m) => m.email),
      }
    })
  }, [mailboxes])

  // Mirror the draft to localStorage on every relevant change, so a reload
  // (expired session, accidental refresh, crash) restores real work instead
  // of quietly reverting to the hardcoded sample content. Debounced since
  // rawCsv alone can be several thousand rows -- writing the whole draft on
  // every keystroke elsewhere (e.g. typing the subject line) would mean
  // re-serializing that large string synchronously each time.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const timeout = setTimeout(() => {
      const toSave: WizardDraft = {
        campaignType,
        campaignName,
        campaignGoal,
        targetSegment,
        rawCsv,
        subject,
        blocks,
        rawHtml,
        rawMarkdown,
        callbackPhoneSettings,
        throttling,
        scheduleType,
        scheduledDate,
        scheduledTime,
      }
      try {
        window.localStorage.setItem(WIZARD_DRAFT_STORAGE_KEY, JSON.stringify(toSave))
      } catch {
        // Ignore storage failures (private browsing, quota, etc.) -- the
        // wizard still works, it just won't survive a reload in that case.
      }
    }, 400)
    return () => clearTimeout(timeout)
  }, [
    campaignType,
    campaignName,
    campaignGoal,
    targetSegment,
    rawCsv,
    subject,
    blocks,
    rawHtml,
    rawMarkdown,
    callbackPhoneSettings,
    throttling,
    scheduleType,
    scheduledDate,
    scheduledTime,
  ])

  // Step Validation
  const validateCurrentStep = (step: number): { isValid: boolean; error?: string } => {
    if (step === 1) {
      if (!String(campaignName || '').trim()) {
        return { isValid: false, error: 'Please enter a campaign name.' }
      }
      return { isValid: true }
    }

    if (step === 2) {
      if (!parsedData?.leads || parsedData.leads.length === 0) {
        return { isValid: false, error: 'Please upload or paste at least one valid lead.' }
      }
      return { isValid: true }
    }

    if (step === 3) {
      if (!String(subject || '').trim()) {
        return { isValid: false, error: 'Please specify an email subject line.' }
      }
      const cleanRawHtml = String(rawHtml || '').trim()
      const hasContent =
        (blocks || []).some(
          (b) => b && b.enabled && String(b.content || '').trim().length > 0
        ) || cleanRawHtml.length > 0
      if (!hasContent) {
        return { isValid: false, error: 'Please add content to your email copy.' }
      }
      return { isValid: true }
    }

    if (step === 4) {
      if (!throttling?.selectedMailboxes || throttling.selectedMailboxes.length === 0) {
        return { isValid: false, error: 'Please select at least one sender mailbox.' }
      }
      if (throttling.minDelaySeconds > throttling.maxDelaySeconds) {
        return { isValid: false, error: 'Minimum delay cannot exceed maximum delay.' }
      }
      return { isValid: true }
    }

    return { isValid: true }
  }

  // Navigation handlers
  const handleNext = () => {
    setStepError(null)
    const val = validateCurrentStep(currentStep)
    if (!val.isValid) {
      setStepError(val.error || 'Please resolve errors before continuing.')
      return
    }

    if (currentStep < 4) {
      setCurrentStep((currentStep + 1) as 1 | 2 | 3 | 4)
    }
  }

  const handleBack = () => {
    setStepError(null)
    if (currentStep > 1) {
      setCurrentStep((currentStep - 1) as 1 | 2 | 3 | 4)
    }
  }

  const handleStepClick = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep < currentStep) {
      setStepError(null)
      setCurrentStep(targetStep)
      return
    }

    for (let s = currentStep; s < targetStep; s++) {
      const val = validateCurrentStep(s)
      if (!val.isValid) {
        setStepError(val.error || `Please complete Step ${s} first.`)
        return
      }
    }

    setStepError(null)
    setCurrentStep(targetStep)
  }

  // Compose the final email body: raw HTML (Raw Code & Upload tab) takes
  // priority when present, since that's what the live preview renders too.
  // Otherwise fall back to the plain-text synthesis from the visual blocks.
  const isRealCallbackNumber = (raw: string): boolean => {
    const digits = raw.replace(/\D/g, '')
    if (digits.length < 10) return false
    // Exchange 555 is reserved for fictional numbers (the studio's placeholder).
    return digits.slice(-7, -4) !== '555'
  }

  const composeBodyTemplate = () => {
    const cleanRawHtml = String(rawHtml || '').trim()
    if (cleanRawHtml.length > 0) {
      return rawHtml
    }

    return (blocks || [])
      .filter((b) => b && b.enabled)
      .map((b) => {
        if (b.type === 'callback-phone') {
          // Only ever emit a hotline the operator actually configured. The
          // studio ships a fictional 555 placeholder; sending that (or any
          // hardcoded fallback) in real mail would give recipients a number
          // that isn't ours.
          const number = callbackPhoneSettings?.phoneNumber || ''
          if (!isRealCallbackNumber(number)) return ''
          return `
---
📞 Direct Callback Hotline: ${callbackPhoneSettings?.displayFormattedNumber || number}
🟢 ${callbackPhoneSettings?.hoursText || ''}
Click to call: tel:${number}
---`
        }
        return String(b.content || '')
      })
      .join('\n\n')
  }

  // Final Launch Action
  const handleLaunchCampaign = async () => {
    const val = validateCurrentStep(4)
    if (!val.isValid) {
      setStepError(val.error || 'Please check review parameters.')
      return
    }

    setIsLaunching(true)
    setStepError(null)

    try {
      // 1. Synthesize the email body, preferring raw HTML when supplied
      const bodyTemplate = composeBodyTemplate()

      const eligibleCount =
        sendableEmails.length > 0 ? sendableEmails.length : parsedData.leads.length

      // 2. Create campaign in campaign store
      const newCampaign = createCampaign({
        name: campaignName,
        domain: activeDomain,
        subject,
        bodyTemplate,
        status: scheduleType === 'now' ? 'running' : 'draft',
        totalLeads: eligibleCount,
        throttling: {
          minDelaySeconds: throttling.minDelaySeconds,
          maxDelaySeconds: throttling.maxDelaySeconds,
          maxPerHour: throttling.maxPerHour,
          selectedMailboxes: throttling.selectedMailboxes,
        },
      })

      // 3. Record Supabase Audit Log
      await insertAuditLog({
        actor: 'user',
        action: 'campaign_created_callback_studio',
        campaign_id: newCampaign.id,
        detail: {
          campaignType,
          campaignName,
          domain: activeDomain,
          totalUploaded: parsedData.leads.length,
          eligibleCount,
          callbackPhone: callbackPhoneSettings.displayFormattedNumber,
          scheduleType,
          selectedMailboxes: throttling.selectedMailboxes,
          timestamp: new Date().toISOString(),
        },
      })

      // 4. If Launch Now, trigger blast sequence
      if (scheduleType === 'now') {
        const leadsPayload = (parsedData?.leads || [])
          .map((l: any) => {
            const rawEmail =
              l.email ||
              l.Email ||
              l['Email Address'] ||
              l['email_address'] ||
              l['contact_email'] ||
              Object.values(l).find((v) => typeof v === 'string' && v.includes('@')) ||
              ''
            const email = String(rawEmail || '').trim().toLowerCase()
            return {
              email,
              firstName: String(l.firstName || l.FirstName || l['First Name'] || '').trim(),
              lastName: String(l.lastName || l.LastName || l['Last Name'] || '').trim(),
              company: String(l.company || l.Company || l['Company Name'] || '').trim(),
              phone: String(l.phone || l.Phone || l['Phone Number'] || '').trim(),
              metadata: l.customFields || {},
            }
          })
          .filter((l) => l.email.length > 0 && l.email.includes('@'))

        if (leadsPayload.length > 0) {
          const leadRows = leadsPayload.map((l) => ({
            id: crypto.randomUUID(),
            domain: activeDomain,
            email: l.email,
            first_name: l.firstName,
            last_name: l.lastName,
            company: l.company,
            phone: l.phone,
            status: 'active' as const,
            tags: ['wizard-upload', campaignName],
            score: 50,
            custom_fields: l.metadata,
          }))

          insertLeadRows(leadRows).catch((err) => {
            console.warn('[wizard] Non-blocking: failed to save leads to Supabase:', err)
          })
        }

        await fireBlast(newCampaign.id, { leads: leadsPayload })
      }

      // 5. Clear draft and redirect to /campaigns
      draftStore.resetDraft()
      clearWizardDraft()
      router.push('/campaigns')
    } catch (err: any) {
      setStepError(err.message || 'Failed to dispatch campaign. Please verify fleet and try again.')
    } finally {
      setIsLaunching(false)
    }
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header Strip with Back Link, Domain Badge & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/campaigns"
            className="p-2.5 rounded-2xl bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200/80 transition-all cursor-pointer shadow-2xs"
            aria-label="Back to Campaigns"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                Create Outreach Campaign
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#3382F9]/10 text-[#3382F9] border border-[#3382F9]/20">
                {activeDomain}
              </span>
              <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#6DC786]/20 text-[#15803D] border border-[#6DC786]/30">
                <PhoneCall className="w-2.5 h-2.5" />
                <span>Callback Enabled</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              4-Step Callback-Centric Email Studio with Local AI Copilot.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset all campaign wizard inputs back to defaults?')) {
                setCampaignName('Q3 Inbound Callback Outreach')
                setSubject('{Quick call regarding|Direct question on} {{company}} deliverability')
                setBlocks(INITIAL_EMAIL_BLOCKS)
                setRawHtml('')
                setCallbackPhoneSettings(DEFAULT_CALLBACK_SETTINGS)
                setCurrentStep(1)
                clearWizardDraft()
              }
            }}
            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 hover:text-rose-600 border border-slate-200/80 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 4-Step Behance Glass Pill Stepper Navigation */}
      <div className="p-3 rounded-3xl bg-white border border-slate-200/80 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
          {STEP_DEFINITIONS.map((s) => {
            const Icon = s.icon
            const isCurrent = currentStep === s.step
            const isCompleted = currentStep > s.step

            return (
              <button
                key={s.step}
                type="button"
                onClick={() => handleStepClick(s.step)}
                className={`p-3 rounded-2xl text-left transition-all cursor-pointer flex items-center gap-3 ${
                  isCurrent
                    ? 'bg-[#0A041A] text-white shadow-lg shadow-indigo-950/20'
                    : isCompleted
                    ? 'bg-[#6DC786]/10 text-[#15803D] hover:bg-[#6DC786]/20 border border-[#6DC786]/30'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isCurrent
                      ? 'bg-[#3382F9] text-white shadow-sm'
                      : isCompleted
                      ? 'bg-[#6DC786] text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">
                    Step {s.step}: {s.title}
                  </div>
                  <div
                    className={`text-[10px] truncate ${
                      isCurrent ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {s.desc}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Wizard Content Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-[#F6F8FC] border border-slate-200/80 shadow-sm">
        {currentStep === 1 && (
          <Step1CampaignType
            campaignType={campaignType}
            setCampaignType={setCampaignType}
            campaignName={campaignName}
            setCampaignName={setCampaignName}
            campaignGoal={campaignGoal}
            setCampaignGoal={setCampaignGoal}
            validationError={stepError || undefined}
          />
        )}

        {currentStep === 2 && (
          <Step2AudienceSetup
            targetSegment={targetSegment}
            setTargetSegment={setTargetSegment}
            rawCsv={rawCsv}
            setRawCsv={setRawCsv}
            parsedData={parsedData}
            setParsedData={setParsedData}
            sendableEmails={sendableEmails}
            suppressedRecipients={suppressedRecipients}
            setSuppressionResults={setSuppressionResults}
            domain={activeDomain}
            validationError={stepError || undefined}
          />
        )}

        {currentStep === 3 && (
          <Step3ContentStudio
            subject={subject}
            setSubject={setSubject}
            blocks={blocks}
            setBlocks={setBlocks}
            rawHtml={rawHtml}
            setRawHtml={setRawHtml}
            rawMarkdown={rawMarkdown}
            setRawMarkdown={setRawMarkdown}
            callbackPhoneSettings={callbackPhoneSettings}
            setCallbackPhoneSettings={setCallbackPhoneSettings}
            companyName={activeDomain}
            sampleLead={parsedData.leads[0]}
            validationError={stepError || undefined}
          />
        )}

        {currentStep === 4 && (
          <Step4ReviewSchedule
            campaignName={campaignName}
            campaignType={campaignType}
            validLeadsCount={
              sendableEmails.length > 0 ? sendableEmails.length : parsedData.leads.length
            }
            subject={subject}
            throttling={throttling}
            setThrottling={setThrottling}
            scheduleType={scheduleType}
            setScheduleType={setScheduleType}
            scheduledDate={scheduledDate}
            setScheduledDate={setScheduledDate}
            scheduledTime={scheduledTime}
            setScheduledTime={setScheduledTime}
            mailboxes={mailboxes}
            callbackPhoneSettings={callbackPhoneSettings}
            onSendTestEmail={(email) =>
              sendTestEmail(email, {
                subject,
                bodyTemplate: composeBodyTemplate(),
                // Match the real launch (fireBlast passes the same first
                // selected mailbox as from_email) so the test preview
                // actually reflects which mailbox will send the campaign,
                // instead of silently falling back to the server's default
                // SMTP_USER identity.
                from: throttling.selectedMailboxes[0],
              })
            }
            onLaunch={handleLaunchCampaign}
            isLaunching={isLaunching}
            domain={activeDomain}
            validationError={stepError || undefined}
          />
        )}

        {/* Wizard Bottom Navigation Strip */}
        <div className="flex items-center justify-between pt-8 mt-8 border-t border-slate-200/80">
          <button
            type="button"
            onClick={handleBack}
            disabled={currentStep === 1}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold text-slate-700 transition-all cursor-pointer shadow-xs border border-slate-200"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          {currentStep < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#3382F9] hover:bg-[#2563EB] text-white text-xs font-bold shadow-md shadow-[#3382F9]/25 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>Continue to Step {currentStep + 1}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <span className="text-xs text-slate-400 font-medium">
              Review final parameters above before dispatch
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
