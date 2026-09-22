'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { useCampaignStore } from '@/lib/campaign-store'
import type { SendReadinessResult } from '@/lib/readiness-check'
import { calculateChecklistSteps } from '@/lib/first-run'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'
import {
  CheckCircle2,
  Circle,
  Lock,
  Mail,
  ShieldCheck,
  Send,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Loader2,
  RefreshCw,
  AlertCircle,
  Eye,
  Check,
} from 'lucide-react'

interface FirstRunChecklistProps {
  className?: string
}

export const FirstRunChecklist = React.forwardRef<HTMLDivElement, FirstRunChecklistProps>(
  ({ className = '' }, ref) => {
    const {
      domain,
      mailboxes,
      testEmailSent,
      firstRunPreviewMode,
      setFirstRunPreviewMode,
      sendTestEmail,
      setTestEmailSent,
      stats,
      setTotalSent,
      totalWarmupCap,
      warmupRemainingToday,
      rampDay,
    } = useCampaignStore()

    const activeDomain = domain || 'gateways.global'

    // Modal state for connecting mailbox inline
    const [connectModalOpen, setConnectModalOpen] = useState(false)

    // DNS Verification state
    const [isCheckingDns, setIsCheckingDns] = useState(false)
    const [dnsVerified, setDnsVerified] = useState(true) // default to true since default domain DNS passes

    // Test send form state
    const [testRecipient, setTestRecipient] = useState('')
    const [isSendingTest, setIsSendingTest] = useState(false)
    const [testSuccessMessage, setTestSuccessMessage] = useState<string | null>(null)
    const [testErrorMessage, setTestErrorMessage] = useState<string | null>(null)

    // Inspect DNS status on mount or domain change
    const checkDns = useCallback(async () => {
      setIsCheckingDns(true)
      try {
        const res = await fetch(`/api/readiness?domain=${encodeURIComponent(activeDomain)}`)
        const body = (await res.json()) as { ok: boolean; readiness?: SendReadinessResult }
        const dnsItem = body.readiness?.items.find((i) => i.id === 'dns')
        setDnsVerified(dnsItem?.status === 'green')
      } catch {
        setDnsVerified(false)
      } finally {
        setIsCheckingDns(false)
      }
    }, [activeDomain])

    useEffect(() => {
      checkDns()
    }, [checkDns])

    const handleSendTestEmail = async (e: React.FormEvent) => {
      e.preventDefault()
      const email = testRecipient.trim()
      if (!email || !email.includes('@')) {
        setTestErrorMessage('Please enter a valid destination email address.')
        return
      }

      setIsSendingTest(true)
      setTestErrorMessage(null)
      setTestSuccessMessage(null)

      try {
        const res = await sendTestEmail(email)
        if (res.success) {
          setTestSuccessMessage(`Test email dispatched successfully! Tracking ID: ${res.messageId}`)
        }
      } catch (err: any) {
        setTestErrorMessage(err?.message || 'Failed to dispatch test email.')
      } finally {
        setIsSendingTest(false)
      }
    }

    const { steps, allPrerequisitesMet, completionCount, progressPercent } =
      calculateChecklistSteps({
        mailboxCount: mailboxes.length,
        dnsVerified,
        testEmailSent,
      })

    return (
      <div ref={ref} className={`space-y-6 ${className}`} data-testid="first-run-checklist">
        {/* Onboarding Hero Banner */}
        <Card className="card-opaque glass relative overflow-hidden rounded-3xl p-6 sm:p-8 border border-[#3382F9]/20 shadow-sm bg-gradient-to-br from-[#3382F9]/[0.06] via-white to-white">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className="bg-[#3382F9]/10 text-[#0A041A] border-[#3382F9]/30 font-semibold px-2.5 py-0.5 text-xs flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-[#3382F9]" />
                  First-Run Onboarding
                </Badge>
                {firstRunPreviewMode && (
                  <Badge
                    variant="outline"
                    className="bg-amber-100 text-amber-900 border-amber-300 font-mono text-[11px] px-2 py-0.5"
                  >
                    Preview Simulation Mode
                  </Badge>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Set up sending for <span className="text-[#3382F9] font-mono">{activeDomain}</span>
              </h2>

              <p className="text-sm text-slate-600 leading-relaxed">
                Complete these 4 fundamental steps to establish inbox placement, verify DKIM cryptographic
                signatures, and automatically ignite your Stage 1 graduated ramp schedule.
              </p>
            </div>

            {/* Progress Radial / Bar Card */}
            <div className="flex flex-col items-start md:items-end justify-center bg-white/80 p-4 sm:p-5 rounded-2xl border border-[#3382F9]/15 shadow-2xs shrink-0 min-w-[200px]">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Setup Progress
              </div>
              <div className="flex items-baseline gap-1.5 mt-1">
                <span className="text-3xl font-extrabold text-slate-900 font-mono">
                  {completionCount}
                </span>
                <span className="text-slate-400 font-mono text-sm font-semibold">/ 4 Completed</span>
              </div>

              <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3 overflow-hidden border border-slate-200/60">
                <div
                  className="bg-gradient-to-r from-[#0A041A] to-[#3382F9] h-full rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="mt-2 text-[11px] font-medium text-slate-500">
                {allPrerequisitesMet ? (
                  <span className="text-emerald-600 font-semibold flex items-center gap-1">
                    <Check className="w-3 h-3" /> Ready for automated dispatch
                  </span>
                ) : (
                  <span>{4 - completionCount} steps remaining</span>
                )}
              </div>
            </div>
          </div>

          {/* Simulation Toggle Ribbon for Developers/Evaluators */}
          <div className="mt-6 pt-4 border-t border-indigo-100/70 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-600">
              <span className="font-semibold text-slate-700">Developer Preview Mode:</span>
              <span>Easily test new domain (0 sends) vs. active domain telemetry.</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFirstRunPreviewMode(!firstRunPreviewMode)
                  if (!firstRunPreviewMode) {
                    setTotalSent(0)
                  }
                }}
                className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                  firstRunPreviewMode
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {firstRunPreviewMode ? 'Exit Preview Mode' : 'Toggle Preview Mode'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTotalSent(500)
                  setFirstRunPreviewMode(false)
                }}
                className="px-3 py-1 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-all cursor-pointer shadow-2xs"
              >
                Simulate 500 Sends (Disappear)
              </button>
            </div>
          </div>
        </Card>

        {/* The 4 Core Step Cards */}
        <div className="grid grid-cols-1 gap-4">
          {/* STEP 1: Connect Mailbox */}
          <Card
            className={`card-opaque rounded-2xl p-5 border transition-all duration-200 ${
              steps[0].status === 'completed'
                ? 'border-emerald-200/90 bg-emerald-50/20'
                : 'border-slate-200/90 hover:border-slate-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    steps[0].status === 'completed'
                      ? 'bg-emerald-100/80 text-emerald-700 border-emerald-300/80'
                      : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                  }`}
                >
                  {steps[0].status === 'completed' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <Mail className="w-5 h-5" />
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      Step 1
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">
                      {steps[0].title}
                    </h3>
                    {steps[0].status === 'completed' && (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
                      >
                        {mailboxes.length} {mailboxes.length === 1 ? 'mailbox' : 'mailboxes'} connected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
                    {steps[0].description}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  Connect Mailbox
                </button>
                <Link
                  href="/manage"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Fleet Table</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </Link>
              </div>
            </div>
          </Card>

          {/* STEP 2: Verify DNS */}
          <Card
            className={`card-opaque rounded-2xl p-5 border transition-all duration-200 ${
              steps[1].status === 'completed'
                ? 'border-emerald-200/90 bg-emerald-50/20'
                : 'border-slate-200/90 hover:border-slate-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    steps[1].status === 'completed'
                      ? 'bg-emerald-100/80 text-emerald-700 border-emerald-300/80'
                      : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                  }`}
                >
                  {steps[1].status === 'completed' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      Step 2
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">
                      {steps[1].title}
                    </h3>
                    {steps[1].status === 'completed' ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
                      >
                        SPF / DKIM / DMARC Valid
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="bg-rose-50 text-rose-700 border-rose-200 text-[10px]"
                      >
                        DNS Records Pending
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
                    {steps[1].description}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={checkDns}
                  disabled={isCheckingDns}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCheckingDns ? 'animate-spin text-indigo-600' : ''}`} />
                  <span>{isCheckingDns ? 'Probing...' : 'Re-probe DNS'}</span>
                </button>
                <Link
                  href="/manage#health"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Manage DNS</span>
                  <ExternalLink className="w-3 h-3 text-indigo-500" />
                </Link>
              </div>
            </div>
          </Card>

          {/* STEP 3: Send a test email to yourself */}
          <Card
            className={`card-opaque rounded-2xl p-5 border transition-all duration-200 ${
              steps[2].status === 'completed'
                ? 'border-emerald-200/90 bg-emerald-50/20'
                : 'border-slate-200/90 hover:border-slate-300'
            }`}
          >
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      steps[2].status === 'completed'
                        ? 'bg-emerald-100/80 text-emerald-700 border-emerald-300/80'
                        : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                    }`}
                  >
                    {steps[2].status === 'completed' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Send className="w-5 h-5" />
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        Step 3
                      </span>
                      <h3 className="text-base font-semibold text-slate-900">
                        {steps[2].title}
                      </h3>
                      {steps[2].status === 'completed' ? (
                        <Badge
                          variant="outline"
                          className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
                        >
                          Verified Synthetic Send
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]"
                        >
                          Required Before Live Ramp
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
                      {steps[2].description}
                    </p>
                  </div>
                </div>

                {steps[2].status === 'completed' && (
                  <button
                    type="button"
                    onClick={() => setTestEmailSent(false)}
                    className="text-xs text-slate-500 hover:text-slate-700 underline self-start sm:self-center cursor-pointer"
                  >
                    Reset step to test again
                  </button>
                )}
              </div>

              {/* Inline Quick Send Form */}
              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                  <span>Today&apos;s Warmup Send Allowance:</span>
                </span>
                <span className="font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                  {warmupRemainingToday} / {totalWarmupCap} remaining (Day {rampDay})
                </span>
              </div>

              <form
                onSubmit={handleSendTestEmail}
                className="bg-white/70 p-4 rounded-xl border border-slate-200/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
              >
                <div className="relative flex-1">
                  <Input
                    type="email"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="Enter your personal or test inbox (e.g. founder@domain.com)"
                    className="text-xs h-9 bg-white border-slate-300 focus-visible:ring-indigo-500"
                    disabled={isSendingTest}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSendingTest || !testRecipient}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  {isSendingTest ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Dispatching...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{steps[2].status === 'completed' ? 'Resend Test Ping' : 'Send Test Ping'}</span>
                    </>
                  )}
                </button>
              </form>

              {/* Warmup Allowance Notice */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-500 px-1 gap-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                  <span>
                    Today&apos;s Warmup Allowance:{' '}
                    <strong className="font-mono text-indigo-700 font-semibold">{warmupRemainingToday} sends remaining</strong>{' '}
                    of {totalWarmupCap} daily cap (Day {rampDay} Warmup)
                  </span>
                </span>
                {warmupRemainingToday === 0 && (
                  <span className="text-amber-600 font-semibold">
                    Daily cap reached — next window opens tomorrow
                  </span>
                )}
              </div>

              {/* Status alerts */}
              {testSuccessMessage && (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{testSuccessMessage}</span>
                </div>
              )}

              {testErrorMessage && (
                <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{testErrorMessage}</span>
                </div>
              )}
            </div>
          </Card>

          {/* STEP 4: Ramp starts automatically once 1–3 are done */}
          <Card
            className={`card-opaque rounded-2xl p-5 border transition-all duration-200 ${
              steps[3].status === 'completed'
                ? 'border-indigo-300 bg-indigo-50/30'
                : 'border-slate-200/70 bg-slate-50/40 opacity-80'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    steps[3].status === 'completed'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 text-slate-400 border-slate-200'
                  }`}
                >
                  {steps[3].status === 'completed' ? (
                    <Sparkles className="w-5 h-5 text-white animate-pulse" />
                  ) : (
                    <Lock className="w-5 h-5 text-slate-400" />
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      Step 4
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">
                      {steps[3].title}
                    </h3>
                    {steps[3].status === 'completed' ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold"
                      >
                        Automated Warmup Unlocked
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="bg-slate-100 text-slate-500 border-slate-200 text-[10px]"
                      >
                        Locked Until Steps 1–3 Complete
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
                    {steps[3].description}
                  </p>
                </div>
              </div>

              <div className="self-start sm:self-center shrink-0">
                {steps[3].status === 'completed' ? (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Stage 1 Ready (500 sends/day)</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-xs font-medium">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Auto-starts upon verification</span>
                  </div>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Inline Connect Mailbox Modal integration */}
        <ConnectMailboxModal open={connectModalOpen} onOpenChange={setConnectModalOpen} />
      </div>
    )
  }
)

FirstRunChecklist.displayName = 'FirstRunChecklist'
