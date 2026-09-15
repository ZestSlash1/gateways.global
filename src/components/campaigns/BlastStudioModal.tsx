'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { useCampaignStore } from '@/lib/campaign-store'
import { AudienceStep } from './AudienceStep'
import { MessageTemplateStep } from './MessageTemplateStep'
import { MailboxThrottlingStep } from './MailboxThrottlingStep'
import { BlastLaunchSummary } from './BlastLaunchSummary'
import {
  validateAudienceStep,
  validateMessageStep,
  validateMailboxStep,
} from './wizard-helpers'
import { type ParsedLeadsResult } from '@/lib/blast-utils'
import {
  Rocket,
  Users,
  Mail,
  Sliders,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  X,
  Sparkles,
} from 'lucide-react'

const STEP_DEFINITIONS = [
  { step: 1, title: 'Audience', icon: Users, desc: 'Leads & CSV' },
  { step: 2, title: 'Message', icon: Mail, desc: 'Copy & Spintax' },
  { step: 3, title: 'Senders', icon: Sliders, desc: 'Fleet & Jitter' },
  { step: 4, title: 'Launch', icon: Rocket, desc: 'Pre-flight & Fire' },
] as const

export function BlastStudioModal() {
  const {
    blastModalOpen,
    setBlastModalOpen,
    mailboxes,
    createCampaign,
    fireBlast,
  } = useCampaignStore()

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1)
  const [campaignName, setCampaignName] = useState('Q3 Enterprise Outbound Blast')
  const [rawCsv, setRawCsv] = useState('')
  const [parsedData, setParsedData] = useState<ParsedLeadsResult>({
    headers: [],
    leads: [],
    invalidCount: 0,
  })
  const [subject, setSubject] = useState('{Quick question|Touching base regarding} {{company}} deliverability')
  const [bodyTemplate, setBodyTemplate] = useState(
    'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nBest,\nAlex\n\nPS: Reply stop to opt out.'
  )
  const [selectedMailboxes, setSelectedMailboxes] = useState<string[]>([])
  const [minDelaySeconds, setMinDelaySeconds] = useState(20)
  const [maxDelaySeconds, setMaxDelaySeconds] = useState(45)
  const [stepError, setStepError] = useState<string | null>(null)
  const [isLaunching, setIsLaunching] = useState(false)

  // Listen to custom window event to ensure triggers from Topbar or banners always open modal
  useEffect(() => {
    const handleOpenEvent = () => setBlastModalOpen(true)
    window.addEventListener('conduit:open-blast-studio', handleOpenEvent)
    return () => window.removeEventListener('conduit:open-blast-studio', handleOpenEvent)
  }, [setBlastModalOpen])

  // Initialize selected mailboxes when modal opens
  useEffect(() => {
    if (blastModalOpen && selectedMailboxes.length === 0 && mailboxes.length > 0) {
      const activeEmails = mailboxes
        .filter((m) => m.status === 'active')
        .map((m) => m.email)
      setSelectedMailboxes(activeEmails.length > 0 ? activeEmails : [mailboxes[0].email])
    }
  }, [blastModalOpen, mailboxes, selectedMailboxes.length])

  // Navigation & Step Validation
  const handleNext = () => {
    setStepError(null)

    if (currentStep === 1) {
      const val = validateAudienceStep(campaignName, parsedData.leads.length)
      if (!val.isValid) {
        setStepError(val.error || 'Please provide campaign name and upload valid leads.')
        return
      }
      setCurrentStep(2)
    } else if (currentStep === 2) {
      const val = validateMessageStep(subject, bodyTemplate)
      if (!val.isValid) {
        setStepError(val.error || 'Please fill out subject and email body template.')
        return
      }
      setCurrentStep(3)
    } else if (currentStep === 3) {
      const val = validateMailboxStep(selectedMailboxes, minDelaySeconds, maxDelaySeconds)
      if (!val.isValid) {
        setStepError(val.error || 'Please select at least one sender mailbox.')
        return
      }
      setCurrentStep(4)
    }
  }

  const handleBack = () => {
    setStepError(null)
    if (currentStep > 1) {
      setCurrentStep((s) => (s - 1) as 1 | 2 | 3 | 4)
    }
  }

  const handleStepClick = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep < currentStep) {
      setStepError(null)
      setCurrentStep(targetStep)
      return
    }

    if (targetStep > currentStep) {
      // Validate all prerequisite steps up to targetStep
      if (targetStep >= 2) {
        const val1 = validateAudienceStep(campaignName, parsedData.leads.length)
        if (!val1.isValid) {
          setStepError(val1.error || 'Please complete Step 1 (Audience) before proceeding.')
          return
        }
      }
      if (targetStep >= 3) {
        const val2 = validateMessageStep(subject, bodyTemplate)
        if (!val2.isValid) {
          setStepError(val2.error || 'Please complete Step 2 (Message) before proceeding.')
          return
        }
      }
      if (targetStep >= 4) {
        const val3 = validateMailboxStep(selectedMailboxes, minDelaySeconds, maxDelaySeconds)
        if (!val3.isValid) {
          setStepError(val3.error || 'Please complete Step 3 (Senders & Throttle) before proceeding.')
          return
        }
      }

      setStepError(null)
      setCurrentStep(targetStep)
    }
  }

  // Fire Blast Launch
  const handleLaunchBlast = async () => {
    setIsLaunching(true)
    try {
      const avgDelay = Math.max(1, (minDelaySeconds + maxDelaySeconds) / 2)
      const maxPerHour = Math.round((3600 / avgDelay) * Math.max(1, selectedMailboxes.length))

      const newCampaign = createCampaign({
        name: campaignName,
        subject,
        bodyTemplate,
        totalLeads: parsedData.leads.length,
        status: 'running',
        throttling: {
          minDelaySeconds,
          maxDelaySeconds,
          maxPerHour,
          selectedMailboxes,
        },
      })

      await fireBlast(newCampaign.id)

      setTimeout(() => {
        setIsLaunching(false)
        setBlastModalOpen(false)
        setCurrentStep(1)
        setCampaignName('Q3 Enterprise Outbound Blast')
        setRawCsv('')
        setParsedData({ headers: [], leads: [], invalidCount: 0 })
        setSubject('{Quick question|Touching base regarding} {{company}} deliverability')
        setBodyTemplate(
          'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nBest,\nAlex\n\nPS: Reply stop to opt out.'
        )
        setMinDelaySeconds(20)
        setMaxDelaySeconds(45)
        setStepError(null)
      }, 700)
    } catch {
      setIsLaunching(false)
    }
  }

  const sampleLead = parsedData.leads.length > 0 ? parsedData.leads[0] : undefined

  return (
    <Dialog open={blastModalOpen} onOpenChange={setBlastModalOpen}>
      <DialogContent
        open={blastModalOpen}
        showCloseButton={false}
        className="w-[95vw] sm:max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-7 glass border-white/60 shadow-2xl rounded-3xl bg-white/95 backdrop-blur-xl transition-all"
      >
        {/* Wizard Header */}
        <DialogHeader className="space-y-4 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 via-violet-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/25 shrink-0">
                <Rocket className="w-4 h-4 sm:w-5 sm:h-5 animate-pulse" />
              </div>
              <div>
                <DialogTitle className="text-sm sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Blast Studio Wizard
                </DialogTitle>
                <DialogDescription className="text-[11px] sm:text-xs text-slate-500 line-clamp-1 sm:line-clamp-none">
                  Compose, throttle, test, and dispatch enterprise outbound campaigns.
                </DialogDescription>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setBlastModalOpen(false)}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close Blast Studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Stepper Navigation Bar */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2 pt-1">
            {STEP_DEFINITIONS.map((def) => {
              const isCurrent = currentStep === def.step
              const isPast = currentStep > def.step
              const Icon = def.icon

              return (
                <button
                  key={def.step}
                  type="button"
                  onClick={() => handleStepClick(def.step as 1 | 2 | 3 | 4)}
                  className={`p-1.5 sm:p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 ${
                    isCurrent
                      ? 'bg-indigo-50 border-indigo-300 ring-2 ring-indigo-500/20 shadow-xs'
                      : isPast
                      ? 'bg-emerald-50/60 border-emerald-200/80 hover:bg-emerald-50'
                      : 'bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/60 opacity-70'
                  }`}
                >
                  <div
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[11px] sm:text-xs shrink-0 font-bold ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : isPast
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isPast ? <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
                  </div>

                  <div className="min-w-0 hidden sm:block">
                    <span
                      className={`text-xs font-bold block truncate ${
                        isCurrent ? 'text-indigo-950' : isPast ? 'text-emerald-950' : 'text-slate-600'
                      }`}
                    >
                      {def.title}
                    </span>
                    <span className="text-[10px] text-slate-400 block truncate">
                      {def.desc}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </DialogHeader>

        {/* Dynamic Step Body */}
        <div className="py-2">
          {currentStep === 1 && (
            <AudienceStep
              campaignName={campaignName}
              setCampaignName={setCampaignName}
              rawCsv={rawCsv}
              setRawCsv={setRawCsv}
              parsedData={parsedData}
              setParsedData={setParsedData}
              validationError={stepError || undefined}
            />
          )}

          {currentStep === 2 && (
            <MessageTemplateStep
              subject={subject}
              setSubject={setSubject}
              bodyTemplate={bodyTemplate}
              setBodyTemplate={setBodyTemplate}
              headers={parsedData.headers}
              sampleLead={sampleLead}
              validationError={stepError || undefined}
            />
          )}

          {currentStep === 3 && (
            <MailboxThrottlingStep
              selectedMailboxes={selectedMailboxes}
              setSelectedMailboxes={setSelectedMailboxes}
              minDelaySeconds={minDelaySeconds}
              setMinDelaySeconds={setMinDelaySeconds}
              maxDelaySeconds={maxDelaySeconds}
              setMaxDelaySeconds={setMaxDelaySeconds}
              totalLeads={parsedData.leads.length}
              subject={subject}
              bodyTemplate={bodyTemplate}
              validationError={stepError || undefined}
            />
          )}

          {currentStep === 4 && (
            <BlastLaunchSummary
              campaignName={campaignName}
              validLeadsCount={parsedData.leads.length}
              headers={parsedData.headers}
              subject={subject}
              bodyTemplate={bodyTemplate}
              selectedMailboxes={selectedMailboxes}
              minDelaySeconds={minDelaySeconds}
              maxDelaySeconds={maxDelaySeconds}
              onLaunch={handleLaunchBlast}
              isLaunching={isLaunching}
              sampleLead={sampleLead}
            />
          )}
        </div>

        {/* Wizard Footer (Back / Next Navigation) */}
        {currentStep < 4 && (
          <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={handleBack}
              disabled={currentStep === 1}
              className={`inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                currentStep === 1
                  ? 'opacity-0 pointer-events-none'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-500/25 hover:shadow-indigo-500/35 transition-all cursor-pointer active:scale-95"
            >
              <span>Continue</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
