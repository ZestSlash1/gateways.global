'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useBlastDraftStore } from '@/lib/blast-draft-store'
import { useCampaignStore } from '@/lib/campaign-store'
import { getTodaysCap } from '@/lib/ramp-guard'
import { insertAuditLog } from '@/lib/supabase'
import { LeadsStep } from '@/components/campaigns/steps/LeadsStep'
import { MessageStep } from '@/components/campaigns/steps/MessageStep'
import { SendWindowStep } from '@/components/campaigns/steps/SendWindowStep'
import { ReviewStep } from '@/components/campaigns/steps/ReviewStep'
import {
  validateAudienceStep,
  validateMessageStep,
  validateMailboxStep,
} from '@/components/campaigns/wizard-helpers'
import {
  Users,
  Mail,
  Sliders,
  Rocket,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  CheckCircle2,
} from 'lucide-react'

const STEP_DEFINITIONS = [
  { step: 1, title: 'Audience', icon: Users, desc: 'Leads & Suppression' },
  { step: 2, title: 'Message', icon: Mail, desc: 'Copy & Locked Footer' },
  { step: 3, title: 'Send Window', icon: Sliders, desc: 'Cap & Jitter' },
  { step: 4, title: 'Review', icon: Rocket, desc: 'Summary & Launch' },
] as const

export default function NewCampaignPage() {
  const router = useRouter()
  const { domain, createCampaign, fireBlast, mailboxes } = useCampaignStore()
  const activeDomain = domain || 'gateways.global'

  const draft = useBlastDraftStore()

  const [stepError, setStepError] = useState<string | null>(null)
  const [isLaunching, setIsLaunching] = useState(false)
  const [todayCap, setTodayCap] = useState(2500)

  // Fetch true today's cap from ramp-guard
  useEffect(() => {
    async function loadCap() {
      try {
        const res = await getTodaysCap(activeDomain)
        setTodayCap(res.cap)
      } catch (err) {
        console.error('Failed to fetch cap:', err)
      }
    }
    loadCap()
  }, [activeDomain])

  // Initialize selected mailboxes from store if draft has none
  useEffect(() => {
    if (draft.selectedMailboxes.length === 0 && mailboxes.length > 0) {
      const active = mailboxes.filter((m) => m.status === 'active').map((m) => m.email)
      draft.setSelectedMailboxes(active.length > 0 ? active : [mailboxes[0].email])
    }
  }, [draft.selectedMailboxes.length, mailboxes, draft])

  // Effective leads count for validation and launching
  const eligibleLeadsCount =
    draft.sendableEmails.length > 0
      ? draft.sendableEmails.length
      : draft.parsedData.leads.length - draft.suppressedRecipients.length

  // Step navigation
  const handleNext = () => {
    setStepError(null)

    if (draft.currentStep === 1) {
      const val = validateAudienceStep(draft.campaignName, draft.parsedData.leads.length)
      if (!val.isValid) {
        setStepError(val.error || 'Please provide campaign name and upload valid leads.')
        return
      }
      draft.setCurrentStep(2)
    } else if (draft.currentStep === 2) {
      const val = validateMessageStep(draft.subject, draft.bodyTemplate)
      if (!val.isValid) {
        setStepError(val.error || 'Please provide subject line and email body.')
        return
      }
      draft.setCurrentStep(3)
    } else if (draft.currentStep === 3) {
      const val = validateMailboxStep(
        draft.selectedMailboxes,
        draft.minDelaySeconds,
        draft.maxDelaySeconds
      )
      if (!val.isValid) {
        setStepError(val.error || 'Please select at least one sender mailbox.')
        return
      }
      draft.setCurrentStep(4)
    }
  }

  const handleBack = () => {
    setStepError(null)
    if (draft.currentStep > 1) {
      draft.setCurrentStep((draft.currentStep - 1) as 1 | 2 | 3 | 4)
    }
  }

  const handleStepClick = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep < draft.currentStep) {
      setStepError(null)
      draft.setCurrentStep(targetStep)
      return
    }

    if (targetStep > draft.currentStep) {
      if (targetStep >= 2) {
        const val1 = validateAudienceStep(draft.campaignName, draft.parsedData.leads.length)
        if (!val1.isValid) {
          setStepError(val1.error || 'Please complete Step 1 (Audience) first.')
          return
        }
      }
      if (targetStep >= 3) {
        const val2 = validateMessageStep(draft.subject, draft.bodyTemplate)
        if (!val2.isValid) {
          setStepError(val2.error || 'Please complete Step 2 (Message) first.')
          return
        }
      }
      if (targetStep >= 4) {
        const val3 = validateMailboxStep(
          draft.selectedMailboxes,
          draft.minDelaySeconds,
          draft.maxDelaySeconds
        )
        if (!val3.isValid) {
          setStepError(val3.error || 'Please complete Step 3 (Send Window) first.')
          return
        }
      }
      setStepError(null)
      draft.setCurrentStep(targetStep)
    }
  }

  // Final launch handler
  const handleLaunchBlast = async () => {
    setIsLaunching(true)
    setStepError(null)

    try {
      const effectiveCap =
        draft.rampOverrideActive && draft.rampOverrideCap ? draft.rampOverrideCap : todayCap
      const willSendCount = Math.min(eligibleLeadsCount, effectiveCap)

      // 1. Create local campaign entry
      const newCampaign = createCampaign({
        name: draft.campaignName,
        domain: activeDomain,
        subject: draft.subject,
        bodyTemplate: draft.bodyTemplate,
        totalLeads: eligibleLeadsCount,
        throttling: {
          minDelaySeconds: draft.minDelaySeconds,
          maxDelaySeconds: draft.maxDelaySeconds,
          maxPerHour: Math.round(3600 / Math.max(1, (draft.minDelaySeconds + draft.maxDelaySeconds) / 2)),
          selectedMailboxes: draft.selectedMailboxes,
        },
      })

      // 2. Audit log entry
      await insertAuditLog({
        actor: 'user',
        action: 'blast_launch_initiated',
        campaign_id: newCampaign.id,
        detail: {
          domain: activeDomain,
          totalUploaded: draft.parsedData.leads.length,
          suppressedCount: draft.suppressedRecipients.length,
          eligibleCount: eligibleLeadsCount,
          willSendToday: willSendCount,
          rampCap: effectiveCap,
          rampOverrideActive: draft.rampOverrideActive,
          selectedMailboxes: draft.selectedMailboxes,
          timestamp: new Date().toISOString(),
        },
      })

      // 3. Dispatch blast via blast API
      await fireBlast(newCampaign.id)

      // 4. Reset draft and redirect to /campaigns
      draft.resetDraft()
      router.push('/campaigns')
    } catch (err: any) {
      console.error('Blast launch failed:', err)
      setStepError(err.message || 'Failed to dispatch blast. Please verify fleet and try again.')
    } finally {
      setIsLaunching(false)
    }
  }

  const effectiveCap =
    draft.rampOverrideActive && draft.rampOverrideCap ? draft.rampOverrideCap : todayCap

  return (
    <div className="space-y-6 pb-16">
      {/* Top Header Strip with Back Link & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/campaigns"
            className="p-2.5 rounded-2xl glass hover:bg-white text-slate-600 hover:text-slate-900 border border-slate-200/80 transition-all cursor-pointer shadow-2xs"
            aria-label="Back to Campaigns"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                New Outbound Blast
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {activeDomain}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Draft is automatically saved in real time across sessions.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset all draft inputs back to defaults?')) {
                draft.resetDraft()
              }
            }}
            className="px-3 py-1.5 rounded-xl glass hover:bg-white text-xs font-semibold text-slate-600 hover:text-rose-600 border border-slate-200/80 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Draft</span>
          </button>
        </div>
      </div>

      {/* 4-Step Liquid Glass Stepper Navigation */}
      <div className="p-3 rounded-3xl glass border border-slate-200/80 shadow-xs">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {STEP_DEFINITIONS.map((s) => {
            const Icon = s.icon
            const isCurrent = draft.currentStep === s.step
            const isCompleted = draft.currentStep > s.step

            return (
              <button
                key={s.step}
                type="button"
                onClick={() => handleStepClick(s.step)}
                className={`p-3 rounded-2xl text-left transition-all cursor-pointer flex items-center gap-3 ${
                  isCurrent
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : isCompleted
                    ? 'bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 border border-emerald-500/20'
                    : 'glass text-slate-600 hover:bg-slate-100/60 border border-slate-200/60'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isCurrent
                      ? 'bg-white/20 text-white'
                      : isCompleted
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    Step {s.step}: {s.title}
                  </div>
                  <div className={`text-[10px] truncate ${isCurrent ? 'text-indigo-100' : 'text-slate-400'}`}>
                    {s.desc}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Wizard Content Area */}
      <div className="p-6 sm:p-8 rounded-3xl glass border border-slate-200/80 shadow-md">
        {draft.currentStep === 1 && (
          <LeadsStep
            campaignName={draft.campaignName}
            setCampaignName={draft.setCampaignName}
            rawCsv={draft.rawCsv}
            setRawCsv={draft.setRawCsv}
            parsedData={draft.parsedData}
            setParsedData={draft.setParsedData}
            sendableEmails={draft.sendableEmails}
            suppressedRecipients={draft.suppressedRecipients}
            setSuppressionResults={draft.setSuppressionResults}
            validationError={stepError || undefined}
          />
        )}

        {draft.currentStep === 2 && (
          <MessageStep
            subject={draft.subject}
            setSubject={draft.setSubject}
            bodyTemplate={draft.bodyTemplate}
            setBodyTemplate={draft.setBodyTemplate}
            headers={draft.parsedData.headers}
            sampleLead={draft.parsedData.leads[0]}
            validationError={stepError || undefined}
          />
        )}

        {draft.currentStep === 3 && (
          <SendWindowStep
            selectedMailboxes={draft.selectedMailboxes}
            setSelectedMailboxes={draft.setSelectedMailboxes}
            scheduledDate={draft.scheduledDate}
            setScheduledDate={draft.setScheduledDate}
            windowStart={draft.windowStart}
            windowEnd={draft.windowEnd}
            setSendingWindow={draft.setSendingWindow}
            minDelaySeconds={draft.minDelaySeconds}
            maxDelaySeconds={draft.maxDelaySeconds}
            setDelayJitter={draft.setDelayJitter}
            rampOverrideActive={draft.rampOverrideActive}
            rampOverrideCap={draft.rampOverrideCap}
            setRampOverride={draft.setRampOverride}
            validationError={stepError || undefined}
          />
        )}

        {draft.currentStep === 4 && (
          <ReviewStep
            campaignName={draft.campaignName}
            validLeadsCount={eligibleLeadsCount}
            headers={draft.parsedData.headers}
            subject={draft.subject}
            bodyTemplate={draft.bodyTemplate}
            selectedMailboxes={draft.selectedMailboxes}
            minDelaySeconds={draft.minDelaySeconds}
            maxDelaySeconds={draft.maxDelaySeconds}
            scheduledDate={draft.scheduledDate}
            windowStart={draft.windowStart}
            windowEnd={draft.windowEnd}
            rampCap={effectiveCap}
            rampOverrideActive={draft.rampOverrideActive}
            onLaunch={handleLaunchBlast}
            isLaunching={isLaunching}
            sampleLead={draft.parsedData.leads[0]}
          />
        )}

        {/* Wizard Bottom Navigation Controls */}
        <div className="flex items-center justify-between pt-8 mt-8 border-t border-slate-200/80">
          <button
            type="button"
            onClick={handleBack}
            disabled={draft.currentStep === 1}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl glass hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed text-xs font-semibold text-slate-700 transition-all cursor-pointer shadow-2xs border border-slate-200/80"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          {draft.currentStep < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>Continue</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <span className="text-xs text-slate-400 font-medium">
              Review parameters above before launching
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
