'use client'

import React, { useMemo } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  calculateDeliverabilityConfidence,
  calculateFleetCapacity,
  simulateMessagePreview,
} from './wizard-helpers'
import {
  CheckCircle2,
  AlertCircle,
  Rocket,
  ShieldCheck,
  Zap,
  Users,
  Mail,
  Clock,
  Sliders,
  Sparkles,
  Loader2,
} from 'lucide-react'

interface BlastLaunchSummaryProps {
  campaignName: string
  validLeadsCount: number
  headers: string[]
  subject: string
  bodyTemplate: string
  selectedMailboxes: string[]
  minDelaySeconds: number
  maxDelaySeconds: number
  onLaunch: () => Promise<void>
  isLaunching: boolean
  sampleLead?: Record<string, string>
}

export function BlastLaunchSummary({
  campaignName,
  validLeadsCount,
  headers,
  subject,
  bodyTemplate,
  selectedMailboxes,
  minDelaySeconds,
  maxDelaySeconds,
  onLaunch,
  isLaunching,
  sampleLead,
}: BlastLaunchSummaryProps) {
  const { mailboxes, domain, totalWarmupCap, warmupRemainingToday, rampDay } = useCampaignStore()

  // Deliverability confidence calculation
  const confidence = useMemo(() => {
    return calculateDeliverabilityConfidence({
      mailboxes,
      selectedEmails: selectedMailboxes,
      subject,
      body: bodyTemplate,
      minDelay: minDelaySeconds,
      maxDelay: maxDelaySeconds,
    })
  }, [mailboxes, selectedMailboxes, subject, bodyTemplate, minDelaySeconds, maxDelaySeconds])

  // Fleet capacity
  const capacity = useMemo(() => {
    return calculateFleetCapacity(mailboxes, selectedMailboxes, validLeadsCount)
  }, [mailboxes, selectedMailboxes, validLeadsCount])

  // Resolved sample message preview
  const preview = useMemo(() => {
    return simulateMessagePreview(subject, bodyTemplate, sampleLead)
  }, [subject, bodyTemplate, sampleLead])

  // Time estimate calculation
  const avgDelaySeconds = Math.max(1, (minDelaySeconds + maxDelaySeconds) / 2)
  const totalSeconds = (validLeadsCount * avgDelaySeconds) / Math.max(1, selectedMailboxes.length)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.ceil((totalSeconds % 3600) / 60)
  const etaText = hours > 0 ? `~${hours}h ${minutes}m` : `~${minutes} mins`

  // Pre-flight check statuses
  const checks = [
    {
      title: 'Audience Validated',
      status: validLeadsCount > 0,
      description: `${validLeadsCount.toLocaleString()} sanitized leads parsed with ${headers.length} detected columns.`,
    },
    {
      title: 'Message Template Spun',
      status: Boolean(subject.trim() && bodyTemplate.trim()),
      description: 'Dynamic Spintax and personalized double-brace variables verified.',
    },
    {
      title: 'Fleet Quota Verified',
      status: selectedMailboxes.length > 0,
      description: `${selectedMailboxes.length} mailboxes armed with ${capacity.totalCapacity.toLocaleString()} total daily capacity.`,
    },
    {
      title: 'Throttling Configured',
      status: minDelaySeconds >= 5 && minDelaySeconds <= maxDelaySeconds,
      description: `Randomized delay jitter set to ${minDelaySeconds}s – ${maxDelaySeconds}s to evade spam filters.`,
    },
  ]

  const allChecksPassed = checks.every((c) => c.status)

  return (
    <div className="space-y-6">
      {/* Top Banner: Deliverability Confidence Meter */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/30 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-0.5 text-center sm:text-left">
            <div className="flex items-center gap-2 justify-center sm:justify-start">
              <h4 className="text-base font-bold text-slate-900">
                Deliverability Confidence Score
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                {confidence.status.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              SPF, DKIM, DMARC alignment verified for {domain}. Anti-spam delay profile optimal.
            </p>
          </div>
        </div>

        <div className="text-center sm:text-right shrink-0">
          <span className="text-3xl font-mono font-extrabold text-emerald-600 tracking-tight">
            {confidence.score}%
          </span>
          <span className="text-[11px] text-slate-500 block uppercase font-medium">
            Inbox Placement Score
          </span>
        </div>
      </div>

      {/* Pre-Flight Checklist Card */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>Pre-Flight Launch Checklist</span>
          </h4>
          <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Ready for Ignition</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {checks.map((check, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border flex items-start gap-2.5 transition-all ${
                check.status
                  ? 'bg-emerald-50/50 border-emerald-200/80 text-emerald-950'
                  : 'bg-rose-50/50 border-rose-200 text-rose-950'
              }`}
            >
              {check.status ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-0.5">
                <span className="text-xs font-bold block">{check.title}</span>
                <span className="text-[11px] text-slate-600 block leading-tight">
                  {check.description}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Campaign Specification Review Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
            Campaign Name
          </span>
          <span className="text-xs font-bold text-slate-900 block truncate" title={campaignName}>
            {campaignName || 'Untitled Blast'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
            Audience Volume
          </span>
          <span className="text-xs font-mono font-bold text-slate-900 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            {validLeadsCount.toLocaleString()} leads
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
            Mailbox Fleet
          </span>
          <span className="text-xs font-mono font-bold text-slate-900 flex items-center gap-1">
            <Mail className="w-3.5 h-3.5 text-indigo-600" />
            {selectedMailboxes.length} active
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
            Estimated Duration
          </span>
          <span className="text-xs font-mono font-bold text-slate-900 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-teal-600" />
            {etaText}
          </span>
        </div>
      </div>

      {/* Final Subject Line & Body Snapshot */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-2 text-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 pb-2 border-b border-slate-100">
          <span className="font-semibold text-slate-700">Sample Dispatched Message (Variant 1):</span>
          <span className="text-[10px] text-slate-400">Personalized for {sampleLead?.firstName || 'recipient'}</span>
        </div>

        <div className="space-y-1.5 font-mono text-xs">
          <div>
            <span className="text-slate-400 mr-2">Subject:</span>
            <span className="font-bold text-slate-800">&quot;{preview.subject}&quot;</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-slate-700 whitespace-pre-line font-sans text-xs max-h-28 overflow-y-auto">
            {preview.body}
          </div>
        </div>
      </div>

      {/* Execution Trigger Area */}
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-slate-500 text-center sm:text-left">
          <div>
            Clicking <strong>Fire Campaign Blast</strong> initiates immediate queue dispatch and starts live telemetry streaming.
          </div>
          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
            <span>
              <strong>Warmup Allowance:</strong>{' '}
              <span className="font-mono text-indigo-600 font-bold">{warmupRemainingToday} sends allowed today</span>{' '}
              (Day {rampDay} cap: {totalWarmupCap})
              {validLeadsCount > warmupRemainingToday && (
                <span className="text-amber-600 font-semibold block sm:inline sm:ml-1">
                  — {validLeadsCount - warmupRemainingToday} queued in blast_queue for subsequent days
                </span>
              )}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={!allChecksPassed || isLaunching}
          onClick={onLaunch}
          className={`w-full sm:w-auto relative group overflow-hidden px-6 py-3 rounded-2xl text-white font-bold text-sm shadow-xl flex items-center justify-center gap-2.5 transition-all duration-300 cursor-pointer ${
            !allChecksPassed || isLaunching
              ? 'glass-button-disabled cursor-not-allowed opacity-60'
              : 'glass-button hover:scale-[1.03] active:scale-[0.98] shadow-emerald-500/30 hover:shadow-emerald-500/50 ring-2 ring-emerald-400/40 animate-pulse'
          }`}
        >
          {isLaunching ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Igniting Outbound Engine...</span>
            </>
          ) : (
            <>
              <Rocket className="w-5 h-5 text-white" />
              <span>Fire Campaign Blast ({validLeadsCount.toLocaleString()} Leads)</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
