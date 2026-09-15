'use client'

import React, { useState, useEffect } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { getTodaysCap, type RampCapResult } from '@/lib/ramp-guard'
import { insertAuditLog } from '@/lib/supabase'
import {
  Lock,
  AlertTriangle,
  Sliders,
  Calendar,
  Clock,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

interface SendWindowStepProps {
  selectedMailboxes: string[]
  setSelectedMailboxes: (mailboxes: string[]) => void
  scheduledDate: string
  setScheduledDate: (date: string) => void
  windowStart: string
  windowEnd: string
  setSendingWindow: (start: string, end: string) => void
  minDelaySeconds: number
  maxDelaySeconds: number
  setDelayJitter: (min: number, max: number) => void
  rampOverrideActive: boolean
  rampOverrideCap: number | null
  setRampOverride: (active: boolean, cap?: number | null) => void
  validationError?: string
}

export function SendWindowStep({
  selectedMailboxes,
  setSelectedMailboxes,
  scheduledDate,
  setScheduledDate,
  windowStart,
  windowEnd,
  setSendingWindow,
  minDelaySeconds,
  maxDelaySeconds,
  setDelayJitter,
  rampOverrideActive,
  rampOverrideCap,
  setRampOverride,
  validationError,
}: SendWindowStepProps) {
  const { domain, mailboxes } = useCampaignStore()
  const activeDomain = domain || 'gateways.global'

  const [capInfo, setCapInfo] = useState<RampCapResult>({ cap: 2500, rampDay: 4 })
  const [loadingCap, setLoadingCap] = useState(true)

  // Ramp override modal state
  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState(false)
  const [domainConfirmationInput, setDomainConfirmationInput] = useState('')
  const [customOverrideCap, setCustomOverrideCap] = useState(5000)
  const [overrideError, setOverrideError] = useState<string | null>(null)

  // Fetch true today's cap from ramp-guard
  useEffect(() => {
    let mounted = true
    async function loadCap() {
      setLoadingCap(true)
      try {
        const result = await getTodaysCap(activeDomain)
        if (mounted) setCapInfo(result)
      } catch (err) {
        console.error('Error fetching ramp cap:', err)
      } finally {
        if (mounted) setLoadingCap(false)
      }
    }
    loadCap()
    return () => {
      mounted = false
    }
  }, [activeDomain])

  // Automatically select mailboxes if none selected
  useEffect(() => {
    if (selectedMailboxes.length === 0 && mailboxes.length > 0) {
      const activeEmails = mailboxes
        .filter((m) => m.status === 'active')
        .map((m) => m.email)
      setSelectedMailboxes(activeEmails.length > 0 ? activeEmails : [mailboxes[0].email])
    }
  }, [selectedMailboxes.length, mailboxes, setSelectedMailboxes])

  const effectiveCap = rampOverrideActive && rampOverrideCap ? rampOverrideCap : capInfo.cap

  const handleConfirmOverride = async () => {
    setOverrideError(null)
    const normalizedInput = domainConfirmationInput.trim().toLowerCase()
    const targetDomain = activeDomain.trim().toLowerCase()

    if (normalizedInput !== targetDomain) {
      setOverrideError(`Confirmation text must match "${activeDomain}" exactly.`)
      return
    }

    if (!customOverrideCap || customOverrideCap <= 0) {
      setOverrideError('Please enter a valid override volume (> 0).')
      return
    }

    try {
      await insertAuditLog({
        actor: 'user',
        action: 'ramp_override',
        detail: {
          domain: activeDomain,
          originalCap: capInfo.cap,
          overriddenCap: customOverrideCap,
          rampDay: capInfo.rampDay,
          confirmedDomain: normalizedInput,
          timestamp: new Date().toISOString(),
        },
      })
    } catch (err) {
      console.error('Failed to log ramp override audit entry:', err)
    }

    setRampOverride(true, customOverrideCap)
    setIsOverrideModalOpen(false)
    setDomainConfirmationInput('')
  }

  const handleDisableOverride = async () => {
    try {
      await insertAuditLog({
        actor: 'user',
        action: 'ramp_override_disabled',
        detail: {
          domain: activeDomain,
          restoredCap: capInfo.cap,
          timestamp: new Date().toISOString(),
        },
      })
    } catch (err) {
      console.error('Failed to log ramp override disable:', err)
    }
    setRampOverride(false, null)
  }

  const handleToggleMailbox = (email: string) => {
    if (selectedMailboxes.includes(email)) {
      setSelectedMailboxes(selectedMailboxes.filter((e) => e !== email))
    } else {
      setSelectedMailboxes([...selectedMailboxes, email])
    }
  }

  // Select all / Deselect all
  const handleSelectAll = () => {
    if (selectedMailboxes.length === mailboxes.length) {
      setSelectedMailboxes([])
    } else {
      setSelectedMailboxes(mailboxes.map((m) => m.email))
    }
  }

  // Estimated sends per hour calculation
  const avgDelay = Math.max(1, (minDelaySeconds + maxDelaySeconds) / 2)
  const estimatedPerHour = Math.round((3600 / avgDelay) * Math.max(1, selectedMailboxes.length))

  return (
    <div className="space-y-6">
      {/* 1. Today's Ramp Cap Enforcement (Read-Only) & Friction-Gated Override */}
      <div className="p-5 rounded-3xl glass border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Today&apos;s Ramp Cap Enforcement
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Ramp Day {capInfo.rampDay}</span>
              </span>
              {rampOverrideActive && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                  <span>Manual Override Active</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Derived from the active warmup trajectory for{' '}
              <span className="font-semibold text-slate-700 font-mono">{activeDomain}</span>. This cap protects your domain reputation.
            </p>
          </div>

          <div className="shrink-0">
            {rampOverrideActive ? (
              <button
                type="button"
                onClick={handleDisableOverride}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer border border-slate-200"
              >
                Restore Safe Ramp Cap
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsOverrideModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer border border-amber-200"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Override Ramp Cap</span>
              </button>
            )}
          </div>
        </div>

        {/* Read-Only Cap Input Display */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="sm:col-span-2">
            <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
              Enforced Max Sends Today
            </label>
            <div className="relative">
              <input
                type="text"
                readOnly
                disabled
                value={`${effectiveCap.toLocaleString()} emails / day`}
                className="w-full px-4 py-3 rounded-2xl bg-slate-100/90 text-slate-700 font-mono font-bold text-sm border border-slate-200 cursor-not-allowed select-none pl-10"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-semibold">
                Locked Policy
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">
              Warmup Stage
            </label>
            <div className="px-4 py-3 rounded-2xl glass border border-slate-200 text-xs font-medium text-slate-700 flex items-center justify-between">
              <span>Graduated Ramp</span>
              <span className="font-bold text-indigo-600">Day {capInfo.rampDay} of 14</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Scheduled Date & Recipient-Local Sending Window */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-3xl glass border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-bold text-slate-900 tracking-wide">
              Scheduled Start Date
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Leave blank to launch immediately upon review confirmation.
          </p>
          <input
            type="date"
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl glass text-xs font-mono text-slate-800 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        <div className="p-5 rounded-3xl glass border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600" />
              <span className="text-xs font-bold text-slate-900 tracking-wide">
                Recipient-Local Window
              </span>
            </div>
            <span className="text-[10px] font-semibold text-slate-500 px-2 py-0.5 rounded-md bg-slate-100">
              Business Hours
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Sends only during normal business hours in recipient local timezone.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                Window Opens
              </label>
              <input
                type="time"
                value={windowStart}
                onChange={(e) => setSendingWindow(e.target.value, windowEnd)}
                className="w-full px-3 py-2 rounded-xl glass text-xs font-mono text-slate-800 border border-slate-200"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                Window Closes
              </label>
              <input
                type="time"
                value={windowEnd}
                onChange={(e) => setSendingWindow(windowStart, e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass text-xs font-mono text-slate-800 border border-slate-200"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mailbox Fleet Selector */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Sender Mailbox Fleet <span className="text-rose-500">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Rotate outbound dispatches across warmed sender inboxes to safeguard domain reputation.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSelectAll}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 px-2.5 py-1 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
          >
            {selectedMailboxes.length === mailboxes.length ? 'Deselect All' : 'Select All'}
          </button>
        </div>

        {/* Mailbox List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {mailboxes.map((mb) => {
            const isSelected = selectedMailboxes.includes(mb.email)

            return (
              <div
                key={mb.id}
                onClick={() => handleToggleMailbox(mb.email)}
                className={`p-3 rounded-xl border transition-all cursor-pointer select-none flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'bg-indigo-50/60 border-indigo-300/80 shadow-xs ring-1 ring-indigo-500/20'
                    : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {}} // Handled by parent div
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {mb.email}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{mb.provider}</span>
                      <span>•</span>
                      <span>Cap: {mb.dailyLimit}/day</span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                      mb.healthScore >= 98
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {mb.healthScore}%
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {mb.warmupStage}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Throttling Delay Controls & Jitter */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
              <Sliders className="w-3.5 h-3.5" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-900">
                Randomized Delay Jitter (Anti-Spam Throttling)
              </label>
              <p className="text-[11px] text-slate-500">
                Randomizes pause duration between consecutive emails per mailbox.
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-xs font-mono font-bold text-indigo-600">
              {minDelaySeconds}s – {maxDelaySeconds}s
            </span>
            <span className="text-[10px] text-slate-400 block">
              ~{estimatedPerHour.toLocaleString()} msgs/hr fleet throughput
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {/* Min Delay */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Min Delay</span>
              <span className="font-mono font-semibold">{minDelaySeconds} seconds</span>
            </div>
            <input
              type="range"
              min={15}
              max={60}
              step={1}
              value={minDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                setDelayJitter(val, Math.max(val + 5, maxDelaySeconds))
              }}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          {/* Max Delay */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Max Delay</span>
              <span className="font-mono font-semibold">{maxDelaySeconds} seconds</span>
            </div>
            <input
              type="range"
              min={30}
              max={120}
              step={1}
              value={maxDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                setDelayJitter(Math.min(minDelaySeconds, val - 5), val)
              }}
              className="w-full accent-indigo-600 cursor-pointer"
            />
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

      {/* Friction-Gated Ramp Override Confirmation Dialog */}
      <Dialog open={isOverrideModalOpen} onOpenChange={setIsOverrideModalOpen}>
        <DialogContent open={isOverrideModalOpen} className="max-w-md glass border border-amber-300 rounded-3xl p-6 shadow-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2 text-amber-600">
              <ShieldAlert className="w-6 h-6" />
              <DialogTitle className="text-base font-bold text-slate-900">
                Override Warmup Ramp Cap
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-600 mt-2 leading-relaxed">
              Exceeding the automated warmup trajectory puts your domain at high risk of spam folder placement, blocklisting, and domain burn.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 space-y-1">
              <div className="font-bold">Audit Log Notice:</div>
              <div>
                This action is friction-gated and permanently recorded in the immutable{' '}
                <span className="font-mono font-semibold">audit_log</span> table.
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Custom Override Cap (Total Sends Today)
              </label>
              <input
                type="number"
                min={100}
                value={customOverrideCap}
                onChange={(e) => setCustomOverrideCap(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-xl glass text-xs font-mono text-slate-900 border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Type active domain <span className="font-mono font-bold text-amber-700">{activeDomain}</span> to confirm:
              </label>
              <input
                type="text"
                value={domainConfirmationInput}
                onChange={(e) => setDomainConfirmationInput(e.target.value)}
                placeholder={activeDomain}
                className="w-full px-4 py-2.5 rounded-xl glass text-xs font-mono text-slate-900 border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            {overrideError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {overrideError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setIsOverrideModalOpen(false)
                  setDomainConfirmationInput('')
                  setOverrideError(null)
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmOverride}
                disabled={domainConfirmationInput.trim().toLowerCase() !== activeDomain.trim().toLowerCase()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md shadow-amber-600/20 transition-all cursor-pointer"
              >
                Confirm &amp; Log Override
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
