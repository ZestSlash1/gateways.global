'use client'

import React, { useState } from 'react'
import {
  Rocket,
  Clock,
  Send,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Mail,
  Zap,
  PhoneCall,
  Server,
  Calendar,
  Sparkles,
  Info,
  Plus,
} from 'lucide-react'
import {
  calculateDeliverabilityConfidence,
  type ConfidenceResult,
} from '../wizard-helpers'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'
import { useCampaignStore, type MailboxStatus } from '@/lib/campaign-store'
import type { CampaignThrottlingSettings, CallbackPhoneSettings } from '@/lib/types/campaign-types'

export interface Step4ReviewScheduleProps {
  campaignName: string
  campaignType: string
  validLeadsCount: number
  subject: string
  throttling: CampaignThrottlingSettings
  setThrottling: (throttling: CampaignThrottlingSettings) => void
  scheduleType: 'now' | 'scheduled'
  setScheduleType: (type: 'now' | 'scheduled') => void
  scheduledDate: string
  setScheduledDate: (date: string) => void
  scheduledTime: string
  setScheduledTime: (time: string) => void
  mailboxes: MailboxStatus[]
  callbackPhoneSettings: CallbackPhoneSettings
  onSendTestEmail: (
    email: string
  ) => Promise<{ success: boolean; messageId: string; error?: string; status?: number }>
  onLaunch: () => void
  isLaunching: boolean
  domain?: string
  validationError?: string
}

export function Step4ReviewSchedule({
  campaignName,
  campaignType,
  validLeadsCount,
  subject,
  throttling,
  setThrottling,
  scheduleType,
  setScheduleType,
  scheduledDate,
  setScheduledDate,
  scheduledTime,
  setScheduledTime,
  mailboxes,
  callbackPhoneSettings,
  onSendTestEmail,
  onLaunch,
  isLaunching,
  domain = 'gateways.global',
  validationError,
}: Step4ReviewScheduleProps) {
  const { totalWarmupCap, warmupRemainingToday, rampDay } = useCampaignStore()
  const [testEmail, setTestEmail] = useState('')
  const [isSendingTest, setIsSendingTest] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)
  const [testError, setTestError] = useState<string | null>(null)
  const [isAddMailboxOpen, setIsAddMailboxOpen] = useState(false)

  // Toggle mailbox selection
  const handleToggleMailbox = (email: string) => {
    const selected = throttling.selectedMailboxes
    const exists = selected.includes(email)
    let updated: string[]
    if (exists) {
      updated = selected.filter((m) => m !== email)
    } else {
      updated = [...selected, email]
    }
    setThrottling({ ...throttling, selectedMailboxes: updated })
  }

  // Calculate deliverability confidence score
  const confidence: ConfidenceResult = calculateDeliverabilityConfidence({
    mailboxes,
    selectedEmails: throttling.selectedMailboxes,
    subject,
    body: 'Sample body with callback phone',
    minDelay: throttling.minDelaySeconds,
    maxDelay: throttling.maxDelaySeconds,
  })

  // Handle test email send
  const handleSendTest = async () => {
    if (!testEmail || !testEmail.includes('@')) {
      setTestError('Please enter a valid email address.')
      return
    }

    setTestError(null)
    setTestResult(null)
    setIsSendingTest(true)

    try {
      const res = await onSendTestEmail(testEmail)
      if (res.success) {
        setTestResult(`Test email dispatched successfully! Ref: ${res.messageId}`)
      } else {
        setTestError(res.error || 'Failed to send test email.')
      }
    } catch {
      setTestError('Error contacting dispatch worker.')
    } finally {
      setIsSendingTest(false)
    }
  }

  const avgDelay = Math.round((throttling.minDelaySeconds + throttling.maxDelaySeconds) / 2)
  const effectiveCapacity = throttling.selectedMailboxes.length * (3600 / Math.max(1, avgDelay))
  const projectedPerHour = Math.min(throttling.maxPerHour, Math.round(effectiveCapacity))

  return (
    <div className="space-y-8">
      {/* Step Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-[#3382F9]/10 text-[#3382F9] border border-[#3382F9]/20">
            Step 4 of 4
          </span>
          <span className="text-xs text-slate-400 font-medium">Final Review & Launch</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 mt-2">
          Throttling, Verification & Dispatch Schedule
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl">
          Review your deliverability confidence score, calibrate randomized send delays across your mailbox fleet,
          and fire a live test preview before initiating production dispatch.
        </p>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 1. Deliverability Confidence Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-[#0A041A] to-[#1E1238] text-white border border-indigo-950/60 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#6DC786]" />
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Deliverability Confidence Rating
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold flex items-center gap-3">
            <span>{confidence.score}%</span>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#6DC786]/20 text-[#6DC786] border border-[#6DC786]/30">
              {confidence.status} Protection
            </span>
          </div>
          <p className="text-xs text-slate-300 max-w-xl">
            Calculated from {throttling.selectedMailboxes.length} warmed mailboxes, {avgDelay}s jitter pacing,
            and locked anti-spam compliance headers on {domain}.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white/5 border border-white/10 shrink-0 w-full md:w-auto text-center md:text-right">
          <div className="text-xs text-slate-400 font-medium">Inbound Callback Hook</div>
          <div className="text-sm font-bold text-white flex items-center justify-center md:justify-end gap-1.5 mt-1">
            <PhoneCall className="w-3.5 h-3.5 text-[#3382F9]" />
            <span>{callbackPhoneSettings.displayFormattedNumber}</span>
          </div>
          <div className="text-[10px] text-[#6DC786] mt-0.5">🟢 Live Dispatch Desk Connected</div>
        </div>
      </div>

      {/* 2. Throttling & Jitter Controls */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#3382F9]" />
              <span>Delay Jitter & Volume Controls</span>
            </h3>
            <p className="text-xs text-slate-500">
              Randomized delays mimic human typing behavior to avoid ESP batch detection.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700">
            ~{projectedPerHour} sends/hr
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Min Delay */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800">Minimum Delay</label>
              <span className="text-xs font-mono font-bold text-[#3382F9]">
                {throttling.minDelaySeconds}s
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={throttling.minDelaySeconds}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10)
                setThrottling({
                  ...throttling,
                  minDelaySeconds: Math.min(val, throttling.maxDelaySeconds),
                })
              }}
              className="w-full accent-[#3382F9] cursor-pointer"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Shortest wait between sends</span>
          </div>

          {/* Max Delay */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800">Maximum Delay</label>
              <span className="text-xs font-mono font-bold text-[#3382F9]">
                {throttling.maxDelaySeconds}s
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={120}
              step={5}
              value={throttling.maxDelaySeconds}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10)
                setThrottling({
                  ...throttling,
                  maxDelaySeconds: Math.max(val, throttling.minDelaySeconds),
                })
              }}
              className="w-full accent-[#3382F9] cursor-pointer"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Longest wait between sends</span>
          </div>

          {/* Max per Hour */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800">Fleet Hourly Cap</label>
              <span className="text-xs font-mono font-bold text-[#3382F9]">
                {throttling.maxPerHour} / hr
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={500}
              step={10}
              value={throttling.maxPerHour}
              onChange={(e) =>
                setThrottling({ ...throttling, maxPerHour: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[#3382F9] cursor-pointer"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Safe upper throughput limit</span>
          </div>
        </div>

        <label className="flex items-start gap-3 pt-4 border-t border-slate-100 cursor-pointer">
          <input
            type="checkbox"
            data-testid="track-opens-toggle"
            checked={throttling.trackOpens ?? false}
            onChange={(e) => setThrottling({ ...throttling, trackOpens: e.target.checked })}
            className="mt-0.5 w-4 h-4 accent-[#3382F9] cursor-pointer"
          />
          <span>
            <span className="text-xs font-bold text-slate-800 block">Track opens</span>
            <span className="text-[11px] text-slate-500 block">
              Adds a hidden tracking pixel. Spam filters treat it as a signal, so leave this off for cold
              outreach and judge results by replies and clicks instead.
            </span>
          </span>
        </label>
      </div>

      {/* 3. Mailbox Selection Checklist */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-[#6DC786]" />
              <span>Sender Mailbox Allocation</span>
            </h3>
            <p className="text-xs text-slate-500">
              Recipients are split across the selected mailboxes; each sends up to its own warmup cap per day. Paused mailboxes can&apos;t send.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-700">
              {throttling.selectedMailboxes.length} selected ·{' '}
              {throttling.selectedMailboxes.reduce((sum, email) => sum + (mailboxes.find((m) => m.email === email)?.dailyLimit || 0), 0)}/day today
            </span>
            <button
              type="button"
              onClick={() => setIsAddMailboxOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Mailbox</span>
            </button>
          </div>
        </div>

        {mailboxes.length === 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>No sender mailboxes connected yet. Add one to enable launch.</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[...mailboxes]
            .sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused'))
            .map((mb) => {
            const isSelected = throttling.selectedMailboxes.includes(mb.email)
            const isPaused = mb.status === 'paused'

            return (
              <div
                key={mb.id}
                onClick={() => {
                  // A paused mailbox's share of the queue would never send.
                  if (!isPaused || isSelected) handleToggleMailbox(mb.email)
                }}
                title={isPaused ? 'Paused mailboxes do not send. Resume it under Settings → Mailboxes first.' : undefined}
                className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between ${
                  isPaused && !isSelected ? 'cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'bg-blue-50/40 border-[#3382F9] shadow-xs'
                    : 'bg-white border-slate-200 opacity-60 hover:opacity-90'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#3382F9] text-white'
                        : 'border border-slate-300 bg-white'
                    }`}
                  >
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">{mb.email}</div>
                    <div className="text-[11px] text-slate-400">
                      {mb.provider} • {mb.warmupStage}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  {isPaused ? (
                    <span className="text-[10px] font-bold uppercase text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Paused</span>
                  ) : (
                    <>
                      <span className="text-xs font-extrabold text-[#6DC786]">{mb.dailyLimit}/day</span>
                      <div className="text-[10px] text-slate-400">today&apos;s cap</div>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 4. Test Email Preview Dispatcher */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#F79009]" />
            <h3 className="text-sm font-bold text-slate-900">Send Live Test Preview</h3>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500">Today&apos;s Warmup Allowance:</span>
            <span className="font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
              {warmupRemainingToday} / {totalWarmupCap} remaining (Day {rampDay})
            </span>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Send a real verification email with your callback banner to verify formatting on mobile & desktop before blasting.
        </p>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="you@company.com"
            className="flex-1 px-4 py-2.5 rounded-2xl text-xs sm:text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
          />
          <button
            type="button"
            onClick={handleSendTest}
            disabled={isSendingTest}
            className="px-5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shrink-0 shadow-sm"
          >
            {isSendingTest ? (
              <span>Sending...</span>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Send Test Preview</span>
              </>
            )}
          </button>
        </div>

        {testResult && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{testResult}</span>
          </div>
        )}

        {testError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{testError}</span>
          </div>
        )}
      </div>

      {/* 5. Schedule & Final Launch Action */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-md space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#3382F9]" />
              <span>Launch Execution Schedule</span>
            </h3>
            <p className="text-xs text-slate-500">
              Choose whether to initiate blast sequence immediately or schedule for business hours.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div
            onClick={() => setScheduleType('now')}
            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer ${
              scheduleType === 'now'
                ? 'bg-blue-50/40 border-[#3382F9] shadow-sm'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-xs text-slate-900 mb-1">
              <Zap className="w-4 h-4 text-[#3382F9]" />
              <span>Launch Immediately</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Starts dispatching immediately with dynamic jitter across selected mailboxes.
            </p>
          </div>

          <div
            onClick={() => setScheduleType('scheduled')}
            className={`p-4 rounded-2xl border-2 transition-all cursor-pointer ${
              scheduleType === 'scheduled'
                ? 'bg-blue-50/40 border-[#3382F9] shadow-sm'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-xs text-slate-900 mb-1">
              <Clock className="w-4 h-4 text-[#F79009]" />
              <span>Schedule for Later</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Queues campaign to begin at specified date and time in recipient timezones.
            </p>
          </div>
        </div>

        {scheduleType === 'scheduled' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dispatch Date
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Time (EST)
              </label>
              <input
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>
          </div>
        )}

        {/* Final Launch Button Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-slate-500 space-y-1">
            <div>
              Ready to dispatch <strong className="text-slate-800">{validLeadsCount}</strong> contacts for{' '}
              <strong className="text-slate-800">{campaignName}</strong>.
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
              <span>
                <strong>Today&apos;s Warmup Allowance:</strong>{' '}
                <span className="font-mono font-bold text-indigo-600">{warmupRemainingToday} sends allowed today</span>{' '}
                (Day {rampDay} cap: {totalWarmupCap}).
                {validLeadsCount > warmupRemainingToday && (
                  <span className="text-amber-600 font-semibold block sm:inline sm:ml-1">
                    — Remainder of {validLeadsCount - warmupRemainingToday} queued in blast_queue for tomorrow.
                  </span>
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onLaunch}
            disabled={isLaunching || throttling.selectedMailboxes.length === 0}
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#0A041A] via-[#1E1238] to-[#3382F9] hover:brightness-110 text-white font-extrabold text-sm shadow-xl shadow-indigo-950/25 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            {isLaunching ? (
              <span>Dispatching Engine...</span>
            ) : (
              <>
                <Rocket className="w-4 h-4 text-emerald-400" />
                <span>
                  {scheduleType === 'now' ? 'Launch Campaign Now' : 'Schedule Campaign Blast'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      <ConnectMailboxModal
        open={isAddMailboxOpen}
        onOpenChange={setIsAddMailboxOpen}
        onMailboxCreated={(newEmail) => {
          if (!throttling.selectedMailboxes.includes(newEmail)) {
            setThrottling({
              ...throttling,
              selectedMailboxes: [...throttling.selectedMailboxes, newEmail],
            })
          }
        }}
      />
    </div>
  )
}
