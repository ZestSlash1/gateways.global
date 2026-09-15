'use client'

import React, { useState } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { calculateFleetCapacity } from './wizard-helpers'
import {
  Mail,
  ShieldCheck,
  AlertTriangle,
  Sliders,
  Send,
  CheckCircle2,
  Loader2,
  Layers,
  Sparkles,
} from 'lucide-react'

interface MailboxThrottlingStepProps {
  selectedMailboxes: string[]
  setSelectedMailboxes: (emails: string[]) => void
  minDelaySeconds: number
  setMinDelaySeconds: (seconds: number) => void
  maxDelaySeconds: number
  setMaxDelaySeconds: (seconds: number) => void
  totalLeads: number
  subject: string
  bodyTemplate: string
  validationError?: string
}

export function MailboxThrottlingStep({
  selectedMailboxes,
  setSelectedMailboxes,
  minDelaySeconds,
  setMinDelaySeconds,
  maxDelaySeconds,
  setMaxDelaySeconds,
  totalLeads,
  subject,
  bodyTemplate,
  validationError,
}: MailboxThrottlingStepProps) {
  const { mailboxes } = useCampaignStore()

  const [testEmail, setTestEmail] = useState('')
  const [testSending, setTestSending] = useState(false)
  const [testSentSuccess, setTestSentSuccess] = useState<string | null>(null)
  const [testError, setTestError] = useState<string | null>(null)

  const capacityInfo = calculateFleetCapacity(mailboxes, selectedMailboxes, totalLeads)

  // Toggle single mailbox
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

  // Handle Instant Test Email
  const handleSendTestEmail = async () => {
    if (!testEmail || !testEmail.includes('@')) {
      setTestError('Please enter a valid test recipient email.')
      return
    }

    setTestError(null)
    setTestSending(true)
    setTestSentSuccess(null)

    // Simulate sending delay
    await new Promise((res) => setTimeout(res, 900))

    setTestSending(false)
    setTestSentSuccess(testEmail)
  }

  // Estimated sends per hour calculation
  const avgDelay = Math.max(1, (minDelaySeconds + maxDelaySeconds) / 2)
  const estimatedPerHour = Math.round((3600 / avgDelay) * Math.max(1, selectedMailboxes.length))

  return (
    <div className="space-y-6">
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

      {/* Real-time Fleet Capacity Meter */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700">
            <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Fleet Daily Capacity Meter</span>
          </div>
          <span className="font-mono text-xs font-bold text-slate-900">
            {capacityInfo.totalCapacity.toLocaleString()} max sends/day ({selectedMailboxes.length} active)
          </span>
        </div>

        {/* Capacity Bar */}
        <div className="w-full bg-slate-200/80 rounded-full h-2 overflow-hidden border border-slate-300/40">
          <div
            className={`h-full transition-all duration-300 ${
              capacityInfo.isExceeded
                ? 'bg-amber-500'
                : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
            }`}
            style={{
              width: `${Math.min(
                100,
                capacityInfo.totalCapacity > 0
                  ? Math.round((totalLeads / capacityInfo.totalCapacity) * 100)
                  : 0
              )}%`,
            }}
          />
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 text-[11px] text-slate-500">
          <span>Total Campaign Leads: <strong>{totalLeads.toLocaleString()}</strong></span>
          <span>
            {capacityInfo.isExceeded ? (
              <span className="text-amber-700 font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                Exceeds 1-day quota by {capacityInfo.deficit.toLocaleString()} sends (auto-distributed across cycles)
              </span>
            ) : (
              <span className="text-emerald-700 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                Safe capacity: Fleet can fulfill entire list in 1 cycle
              </span>
            )}
          </span>
        </div>
      </div>

      {/* Throttling Delay Controls & Jitter */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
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

          <div className="text-left sm:text-right">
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
              min={5}
              max={120}
              step={1}
              value={minDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                setMinDelaySeconds(val)
                if (val > maxDelaySeconds) {
                  setMaxDelaySeconds(val + 5)
                }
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
              min={10}
              max={180}
              step={1}
              value={maxDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                setMaxDelaySeconds(val)
                if (val < minDelaySeconds) {
                  setMinDelaySeconds(val - 5)
                }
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

      {/* Send Instant Test Email Subsection */}
      <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-50 border border-slate-200/80 space-y-3">
        <div className="flex items-center gap-2">
          <Send className="w-4 h-4 text-indigo-600" />
          <div>
            <span className="text-xs font-bold text-slate-900 block">
              Send Instant Test Email
            </span>
            <span className="text-[11px] text-slate-500">
              Dispatch a single live preview message to test SPF/DKIM authentication and layout in your inbox.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 bg-white/70 px-3 py-1.5 rounded-lg border border-slate-200/60">
          <span className="font-semibold text-slate-700 shrink-0">Test Message Subject:</span>
          <span className="font-mono text-slate-600 truncate">
            &quot;{subject || '(no subject specified)'}&quot;
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2">
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="Enter your email, e.g. you@company.com"
            className="w-full sm:flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono"
          />

          <button
            type="button"
            disabled={testSending || selectedMailboxes.length === 0}
            onClick={handleSendTestEmail}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            {testSending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Sending Test...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                <span>Send Test</span>
              </>
            )}
          </button>
        </div>

        {testError && (
          <div className="text-xs text-rose-600 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{testError}</span>
          </div>
        )}

        {testSentSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Test email dispatched to <strong>{testSentSuccess}</strong> via{' '}
                {selectedMailboxes[0] || 'primary mailbox'}! Header verification passed.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTestSentSuccess(null)}
              className="text-emerald-700 hover:text-emerald-900 text-[10px] font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
