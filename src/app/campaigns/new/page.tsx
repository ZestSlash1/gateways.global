'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useCampaignStore } from '@/lib/campaign-store'
import { useBlastDraftStore } from '@/lib/blast-draft-store'
import { insertAuditLog, insertLeadRows } from '@/lib/supabase'
import { composeBodyTemplate } from '@/lib/compose-email'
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
  ALL_LEADS,
  clampLeadRange,
  leadEmailOf,
  type LeadRange,
} from '@/components/campaigns/wizard-helpers'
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
  { step: 1, title: 'Campaign', icon: PhoneCall, desc: 'Name and goal' },
  { step: 2, title: 'Audience', icon: Users, desc: 'Upload and check the list' },
  { step: 3, title: 'Content', icon: Mail, desc: 'Subject and email' },
  { step: 4, title: 'Review & Launch', icon: Rocket, desc: 'Mailboxes, pacing, test send' },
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
  leadRange?: LeadRange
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
  const { domain, createCampaign, saveCampaign, deleteCampaign, fireBlast, mailboxes, sendTestEmail, loadRealData } =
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
  const [launchNotice, setLaunchNotice] = useState<string | null>(null)

  // Replace the store's mock mailbox/stats defaults with real data from
  // Supabase, since this wizard is reachable directly without visiting the
  // dashboard home page first (the only other place that calls this).
  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  // Step 1 State: Campaign Type & Objective
  const [campaignType, setCampaignType] = useState<CampaignType>(draft.campaignType ?? 'inbound-callback')
  const [campaignName, setCampaignName] = useState(draft.campaignName ?? '')
  const [campaignGoal, setCampaignGoal] = useState(
    draft.campaignGoal ?? ''
  )

  // Step 2 State: Audience Setup
  const [targetSegment, setTargetSegment] = useState(draft.targetSegment ?? '')
  const [rawCsv, setRawCsv] = useState(draft.rawCsv ?? '')
  // Which uploaded rows this campaign sends to. Kept here rather than in
  // Step 2, which unmounts on every step change, so it survives navigating
  // back and forth and a reload.
  const [leadRange, setLeadRange] = useState<LeadRange>(draft.leadRange ?? ALL_LEADS)
  // A different list makes the old row numbers meaningless.
  const changeRawCsv = useCallback((csv: string) => {
    setRawCsv(csv)
    setLeadRange(ALL_LEADS)
  }, [])
  const [parsedData, setParsedData] = useState<ParsedLeadsResult>({
    headers: [],
    leads: [],
    invalidCount: 0,
  })
  const [sendableEmails, setSendableEmails] = useState<string[]>([])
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
    draft.subject ?? ''
  )
  const [blocks, setBlocks] = useState<EmailBlock[]>(draft.blocks ?? INITIAL_EMAIL_BLOCKS)
  const [rawHtml, setRawHtml] = useState(draft.rawHtml ?? '')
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
      // Paused mailboxes don't send, so a saved draft that still selects
      // one (e.g. the resting gateways.global set) must drop it.
      const validEmails = new Set(mailboxes.filter((m) => m.status !== 'paused').map((m) => m.email))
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
        leadRange,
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
    leadRange,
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

  // The body that is sent: raw HTML when supplied, else the blocks as text
  // (shared with the studio preview, see lib/compose-email.ts).
  const composeBody = () => composeBodyTemplate(blocks || [], String(rawHtml || ''), callbackPhoneSettings)

  // Final Launch Action
  const handleLaunchCampaign = async () => {
    const val = validateCurrentStep(4)
    if (!val.isValid) {
      setStepError(val.error || 'Please check review parameters.')
      return
    }

    // Only Step 2's sendable list is sent. The launch used to queue every
    // parsed row, so leads shown as undeliverable, typo-domain, risky or
    // unverifiable were mailed anyway.
    const sendable = new Set(sendableEmails.map((e) => e.trim().toLowerCase()))
    if (sendable.size === 0) {
      setStepError('No sendable leads: every uploaded address was excluded by the checks in step 2.')
      return
    }

    setIsLaunching(true)
    setStepError(null)
    setLaunchNotice(null)

    const KNOWN = new Set(['email', 'firstname', 'first name', 'first_name', 'lastname', 'last name', 'last_name', 'company', 'company name', 'phone', 'phone number'])
    const leadsPayload = (parsedData?.leads || [])
      .map((l: Record<string, unknown>) => {
        const email = leadEmailOf(l)
        // Every other CSV column becomes a merge field ({{title}}, {{city}}...);
        // they used to be dropped (the code read a customFields key that
        // parsed rows never have), so those tags sent blank.
        const metadata: Record<string, string> = {}
        for (const [key, value] of Object.entries(l)) {
          if (KNOWN.has(key.trim().toLowerCase()) || value === null || value === undefined) continue
          if (typeof value === 'string' && value.includes('@') && value.trim().toLowerCase() === email) continue
          metadata[key] = String(value)
        }
        return {
          email,
          firstName: String(l.firstName || l.FirstName || l['First Name'] || '').trim(),
          lastName: String(l.lastName || l.LastName || l['Last Name'] || '').trim(),
          company: String(l.company || l.Company || l['Company Name'] || '').trim(),
          phone: String(l.phone || l.Phone || l['Phone Number'] || '').trim(),
          metadata,
        }
      })
      .filter((l) => sendable.has(l.email))
    // One row per address.
    const seen = new Set<string>()
    const uniqueLeads = leadsPayload.filter((l) => (seen.has(l.email) ? false : (seen.add(l.email), true)))

    let campaignId: string | null = null
    try {
      const bodyTemplate = composeBody()

      // Saved as a draft first (and waited for): the start request needs the
      // row, and a failed start must not leave a "running" campaign behind.
      const newCampaign = createCampaign(
        {
          name: campaignName,
          domain: activeDomain,
          subject,
          bodyTemplate,
          status: 'draft',
          totalLeads: uniqueLeads.length,
          throttling: {
            minDelaySeconds: throttling.minDelaySeconds,
            maxDelaySeconds: throttling.maxDelaySeconds,
            maxPerHour: throttling.maxPerHour,
            selectedMailboxes: throttling.selectedMailboxes,
            trackOpens: throttling.trackOpens ?? false,
          },
        },
        { persist: false }
      )
      await saveCampaign(newCampaign)
      campaignId = newCampaign.id

      // New addresses are added to the lead list; existing leads are left
      // as they are (this used to reset them to 'active', score 50).
      const leadRows = uniqueLeads.map((l) => ({
        id: crypto.randomUUID(),
        domain: activeDomain,
        email: l.email,
        first_name: l.firstName,
        last_name: l.lastName,
        company: l.company,
        phone: l.phone,
        status: 'active' as const,
        tags: ['wizard-upload', campaignName],
        score: 0,
        custom_fields: l.metadata,
      }))
      const { error: leadsError } = await insertLeadRows(leadRows)
      if (leadsError) console.warn('[wizard] Adding new leads to the lead list failed:', leadsError)

      const result = await fireBlast(newCampaign.id, { leads: uniqueLeads })

      await insertAuditLog({
        actor: 'user',
        action: 'campaign_launched',
        campaign_id: newCampaign.id,
        detail: {
          campaignName,
          uploaded: parsedData.leads.length,
          rows: clampLeadRange(leadRange, parsedData.leads.length),
          queued: uniqueLeads.length,
          allowedToday: result.allowed,
          selectedMailboxes: throttling.selectedMailboxes,
        },
      })

      draftStore.resetDraft()
      clearWizardDraft()
      if (result.warning) {
        // Shown on this page before leaving, so the multi-day drip isn't a surprise.
        setLaunchNotice(result.warning)
        setTimeout(() => router.push('/campaigns'), 6000)
      } else {
        router.push('/campaigns')
      }
    } catch (err: unknown) {
      // Nothing was queued: remove the draft so a retry doesn't leave duplicates.
      if (campaignId) await deleteCampaign(campaignId).catch(() => {})
      setStepError(
        `${err instanceof Error ? err.message : 'Launch failed.'} Nothing was sent.`
      )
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
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Name it, upload the list, write the email, pick sending mailboxes. Sends are held to each mailbox&apos;s daily warmup cap.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset all campaign wizard inputs back to defaults?')) {
                setCampaignName('')
                setCampaignGoal('')
                changeRawCsv('')
                setParsedData({ headers: [], leads: [], invalidCount: 0 })
                setSendableEmails([])
                setSubject('')
                setBlocks(INITIAL_EMAIL_BLOCKS)
                setRawHtml('')
                setCallbackPhoneSettings(DEFAULT_CALLBACK_SETTINGS)
                setCurrentStep(1)
                clearWizardDraft()
              }
            }}
            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 hover:text-danger-strong border border-slate-200/80 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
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
                    ? 'bg-success/10 text-success-strong hover:bg-success/20 border border-success/30'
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
            setRawCsv={changeRawCsv}
            leadRange={leadRange}
            setLeadRange={setLeadRange}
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
            validLeadsCount={sendableEmails.length}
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
                bodyTemplate: composeBody(),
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
            spamCheckRequest={
              throttling.selectedMailboxes[0]
                ? {
                    subject,
                    bodyTemplate: composeBody(),
                    fromMailbox: throttling.selectedMailboxes[0],
                    trackOpens: throttling.trackOpens ?? false,
                  }
                : null
            }
          />
        )}

        {launchNotice && (
          <div className="mt-6 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
            Campaign started. {launchNotice} Opening Campaigns…
          </div>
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
