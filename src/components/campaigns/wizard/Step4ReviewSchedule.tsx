'use client'

import React, { useState } from 'react'
import {
  RefreshCw,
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
import { SpamScorePanel, type SpamCheckRequest } from '@/components/campaigns/SpamScorePanel'
import type { SpamScoreResult } from '@/lib/spam-verdict'
import type { SendReadinessResult } from '@/lib/readiness-check'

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
  launchLocked?: boolean
  domain?: string
  validationError?: string
  /** What the pre-send spam check scores (null until a mailbox is selected). */
  spamCheckRequest: SpamCheckRequest | null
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
  launchLocked,
  domain = 'gateways.global',
  validationError,
  spamCheckRequest,
}: Step4ReviewScheduleProps) {
  const scoreKey = JSON.stringify(spamCheckRequest)
  const [score, setScore] = useState<{ key: string; result: SpamScoreResult | null }>()
  const spamBlocked = !spamCheckRequest || score?.key !== scoreKey || !score.result || score.result.verdict === 'block'
  const domains = [...new Set(throttling.selectedMailboxes.map(email => email.split('@')[1]).filter(Boolean))].sort().join(',')
  const [revision, setRevision] = useState(0)
  const reviewKey = revision + ':' + domains
  const [review, setReview] = useState<{ key: string; checks?: { domain: string; report: SendReadinessResult }[]; error?: string }>()
  const current = review?.key === reviewKey ? review : undefined
  const blocked = !current?.checks?.length || current.checks.some(check => check.report.status === 'red')

  React.useEffect(() => {
    if (!domains) return
    const controller = new AbortController()
    const run = async () => {
      const checks = await Promise.all(domains.split(',').map(async domain => {
        const res = await fetch('/api/readiness?domain=' + encodeURIComponent(domain), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
          cache: 'no-store',
        })
        if (!res.ok) throw new Error('Readiness unavailable for ' + domain + ' (HTTP ' + res.status + ')')
        const body = await res.json()
        const report = body.readiness as SendReadinessResult
        if (!body.ok || !['green', 'yellow', 'red'].includes(report?.status) ||
          !['dns', 'ptr', 'postmaster', 'suppression_sync'].every(id => report.items?.some(item => item.id === id))) {
          throw new Error('Incomplete readiness report for ' + domain)
        }
        return { domain, report }
      }))
      if (!controller.signal.aborted) setReview({ key: reviewKey, checks })
    }
    const timer = window.setTimeout(() => {
      void run().catch(err => {
        if (!controller.signal.aborted) setReview({ key: reviewKey, error: err instanceof Error ? err.message : 'Readiness check failed' })
      })
    }, 300)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [domains, reviewKey])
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
        setTestResult(`Accepted by the mail server (message ID ${res.messageId}). Check the inbox and the spam folder.`)
      } else {
        setTestError(res.error || 'Failed to send test email.')
      }
    } catch {
      setTestError('Error contacting dispatch worker.')
    } finally {
      setIsSendingTest(false)
    }
  }

  // What the selected pool can send today, per the warmup caps the sender
  // enforces (UTC day). The old "~N sends/hr" ignored the caps entirely.
  const selectedPool = mailboxes.filter(
    (m) => m.status !== 'paused' && throttling.selectedMailboxes.includes(m.email)
  )
  const poolCapToday = selectedPool.reduce((sum, m) => sum + (m.dailyLimit || 0), 0)
  const poolLeftToday = selectedPool.reduce((sum, m) => sum + Math.max(0, (m.dailyLimit || 0) - (m.sentToday || 0)), 0)
  const daysAtTodaysCaps =
    validLeadsCount <= poolLeftToday || poolCapToday === 0
      ? 1
      : 1 + Math.ceil((validLeadsCount - poolLeftToday) / poolCapToday)

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Review before launch</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Confirm the verified audience, sending capacity and domain checks. A blocked or incomplete check prevents launch.
        </p>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 1. What will happen */}
      <div className="ops-panel ops-body space-y-2">
        <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Verified audience</div>
        <div className="text-sm">
          Queues <strong>{validLeadsCount.toLocaleString()}</strong> recipients across{' '}
          <strong>{selectedPool.length}</strong> sending mailbox{selectedPool.length === 1 ? '' : 'es'}.
          Today they can send <strong>{poolLeftToday.toLocaleString()}</strong> more (caps total{' '}
          {poolCapToday.toLocaleString()}/day, UTC).
        </div>
        <div className="text-xs text-muted-foreground">
          {selectedPool.length === 0
            ? 'Select at least one mailbox that is not paused.'
            : !poolCapToday ? 'No sending capacity available.'
            : daysAtTodaysCaps <= 1
              ? 'Everything fits in today\'s caps.'
              : `At today's caps that takes about ${daysAtTodaysCaps} days; the rest stays queued and sends as caps refresh (and grow after clean days).`}
        </div>
        {callbackPhoneSettings.phoneNumber && (
          <div className="text-xs text-muted-foreground">Callback number in the email: {callbackPhoneSettings.displayFormattedNumber}</div>
        )}
      </div>

      {/* 2. Throttling & Jitter Controls */}      {/* 2. Throttling & Jitter Controls */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-6">
        <div className="flex flex-wrap gap-2 items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#3382F9]" />
              <span>Pacing</span>
            </h3>
            <p className="text-xs text-slate-500">
              A random wait between consecutive sends from the same mailbox. Daily volume is set by the warmup caps, not here.
            </p>
          </div>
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
              <label className="text-xs font-bold text-slate-800">Max per hour, per mailbox</label>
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
            <span className="text-[10px] text-slate-400 mt-1 block">Only adds spacing; the daily warmup cap still applies</span>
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
        <div className="flex flex-wrap gap-2 items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-success" />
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
                      <span className="text-xs font-extrabold text-success-strong">{mb.dailyLimit}/day</span>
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
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs">
        <SpamScorePanel key={scoreKey} request={spamCheckRequest} autoRun onResult={result => setScore({ key: scoreKey, result })} />
      </div>

      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-warning" />
            <h3 className="text-sm font-bold text-slate-900">Send Live Test Preview</h3>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500">Uses 1 send of the first selected mailbox&apos;s cap</span>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Sends this email for real, from the first selected mailbox, so you can check formatting, where it lands, and SPF/DKIM/DMARC ("Show original" in Gmail).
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

      <section className="ops-panel">
        <div className="ops-panel-head">
          <h2>Domain and fleet checks</h2>
          <button type="button" className="ops-button" onClick={() => setRevision(n => n + 1)} disabled={!domains || !current}>
            <RefreshCw size={14} />Recheck
          </button>
        </div>
        <div className="ops-body space-y-3 text-sm">
          {!domains ? <p>Select a mailbox to check its domain.</p> : !current ? <p role="status">Checking the selected domains…</p> : null}
          {current?.error && <p className="ops-notice" role="alert" data-tone="danger">{current.error}</p>}
          {current?.checks?.map(({domain, report}) => (
            <details key={domain} open={report.status !== 'green'}>
              <summary className="cursor-pointer font-semibold">
                {domain}{' '}
                <span className="ops-status" data-tone={report.status === 'red' ? 'danger' : report.status === 'green' ? 'success' : 'warning'}>
                  {report.status === 'red' ? 'Blocked' : report.status === 'green' ? 'Passed' : 'Review warnings'}
                </span>
              </summary>
              <ul className="divide-y mt-2">
                {report.items.map(item => (
                  <li key={item.id} className="flex items-start gap-3 py-2">
                    <span className="ops-status" data-tone={item.status === 'red' ? 'danger' : item.status === 'green' ? 'success' : 'warning'}>
                      {item.status === 'red' ? 'Blocked' : item.status === 'green' ? 'Pass' : 'Review'}
                    </span>
                    <div className="min-w-0 break-words">
                      <strong>{item.title}</strong>
                      <p className="text-xs text-muted-foreground">{item.reason || item.headline}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>

      {/* 5. Schedule & Final Launch Action */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-md space-y-6">
        <div className="flex flex-wrap gap-2 items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#3382F9]" />
              <span>Launch</span>
            </h3>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          The campaign starts when you launch. There is no scheduler; to start later, come back and launch then.
        </p>

        {/* Final Launch Button Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-slate-500 space-y-1">
            <div>
              <strong className="text-slate-800">{validLeadsCount.toLocaleString()}</strong> recipients will be queued for{' '}
              <strong className="text-slate-800">{campaignName}</strong>.
            </div>
            <div className="text-[11px] text-slate-600">
              {poolLeftToday.toLocaleString()} can send today from the selected mailboxes
              {validLeadsCount > poolLeftToday && `; the other ${(validLeadsCount - poolLeftToday).toLocaleString()} stay queued for the following days`}.
            </div>
          </div>

          <button
            type="button"
            onClick={onLaunch}
            disabled={isLaunching || launchLocked || !validLeadsCount || !selectedPool.length || !poolCapToday || spamBlocked || blocked}
            title={spamBlocked || blocked ? 'Complete all domain and content checks first.' : undefined}
            className="ops-button" data-variant="primary"
          >
            {isLaunching ? (
              <span>Launching…</span>
            ) : (
              <>
                <Send size={15} />
                <span>
                  Launch campaign now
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
