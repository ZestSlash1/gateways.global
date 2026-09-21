'use client'

import React, { useState, useEffect } from 'react'
import {
  useSettingsStore,
} from '@/lib/settings-store'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Gauge,
  Sliders,
  Moon,
  ShieldAlert,
  Clock,
  RotateCcw,
  CheckCircle2,
  Zap,
  Check,
} from 'lucide-react'

export function WarmupThrottleTab() {
  const {
    warmupSettings,
    updateWarmupSettings,
    resetCircuitBreak,
    smtpRelays,
    loadWarmupSettings,
    saveWarmupSettings,
  } = useSettingsStore()

  const { domain, campaigns, mailboxes } = useCampaignStore()

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const activeRelayCount = mailboxes.filter((m) => m.status !== 'paused').length

  // Load persisted settings on mount
  useEffect(() => {
    loadWarmupSettings(domain || 'gateways.global')
  }, [domain, loadWarmupSettings])

  // Calculate throughput
  const avgDelay = Math.max(1, (warmupSettings.minDelaySeconds + warmupSettings.maxDelaySeconds) / 2)
  const estimatedPerHour = Math.round((3600 / avgDelay) * Math.max(1, activeRelayCount))

  const handleSave = async () => {
    setSaving(true)
    const success = await saveWarmupSettings(domain || 'gateways.global', warmupSettings)

    // Propagate updated throttling rules to all running campaigns in real time
    const runningCamps = campaigns.filter((c) => c.status === 'running')
    for (const c of runningCamps) {
      try {
        await fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'modify',
            campaignId: c.id,
            domain: c.domain,
            throttling: {
              minDelaySeconds: warmupSettings.minDelaySeconds,
              maxDelaySeconds: warmupSettings.maxDelaySeconds,
              maxPerHour: warmupSettings.hourlyCap,
            },
          }),
        })
      } catch (err) {
        console.warn('Non-blocking sync error for campaign:', c.id, err)
      }
    }

    setSaving(false)
    if (success) {
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    }
  }

  // Ramp schedule stages (14-day default)
  const rampDays = Array.from({ length: warmupSettings.dailyRampSteps }, (_, i) => {
    const day = i + 1
    // Exponential warmup curve from 20 up to 500
    const quota = Math.round(20 * Math.pow(1.28, day - 1))
    return { day, quota }
  })

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#F79009]" />
            <span>Warmup Orchestration & Deliverability Safety Throttle</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure automated delay jitter, sleep hours, hourly speed caps, and bounce circuit breakers.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0 disabled:opacity-60"
        >
          {saving ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 animate-spin text-amber-400" />
              <span>Saving to Supabase...</span>
            </>
          ) : saved ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>Settings Saved to Database!</span>
            </>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>Save Throttling Rules</span>
            </>
          )}
        </button>
      </div>

      {/* Circuit Breaker Status Banner */}
      {warmupSettings.circuitBreakTriggered ? (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-100 text-rose-700">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-rose-900">
                Outbound Engine Circuit Breaker TRIPPED
              </h4>
              <p className="text-xs text-rose-700 mt-0.5">
                Outbound queue paused automatically because bounce limit exceeded{' '}
                {warmupSettings.maxBouncesBeforeBreak} consecutive hard bounces.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={resetCircuitBreak}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Circuit Breaker</span>
          </button>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>
              <strong>Circuit Breaker Armed:</strong> Auto-trips if hard bounce threshold ({warmupSettings.maxBouncesBeforeBreak} bounces) is hit.
            </span>
          </div>
          <span className="text-[10px] font-mono font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
            Normal (0 Trips)
          </span>
        </div>
      )}

      {/* Throttling Jitter Controls */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#3382F9] flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Randomized Delay Jitter (Anti-Spam Throttling)
              </h3>
              <p className="text-xs text-slate-500">
                Humanizes send patterns with stochastic pauses between consecutive messages.
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-xs font-mono font-bold text-[#3382F9]">
              {warmupSettings.minDelaySeconds}s – {warmupSettings.maxDelaySeconds}s delay
            </span>
            <span className="text-[11px] text-slate-400 block">
              ~{estimatedPerHour.toLocaleString()} msgs/hr fleet capacity ({activeRelayCount} active mailboxes)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
          {/* Min Delay Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-700 font-semibold">
              <span>Minimum Seconds Delay:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={warmupSettings.minDelaySeconds}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    updateWarmupSettings({
                      minDelaySeconds: val,
                      maxDelaySeconds: Math.max(val + 5, warmupSettings.maxDelaySeconds),
                    })
                  }}
                  className="w-16 px-2 py-0.5 text-xs font-mono font-bold text-slate-900 border border-slate-200 rounded-md text-right focus:outline-none focus:ring-1 focus:ring-[#3382F9]"
                />
                <span className="text-[11px] text-slate-400">sec</span>
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={120}
              step={1}
              value={warmupSettings.minDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                updateWarmupSettings({
                  minDelaySeconds: val,
                  maxDelaySeconds: Math.max(val + 5, warmupSettings.maxDelaySeconds),
                })
              }}
              className="w-full accent-[#3382F9] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Fast (5s)</span>
              <span>Cautious (60s)</span>
              <span>Slow (120s)</span>
            </div>
          </div>

          {/* Max Delay Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-700 font-semibold">
              <span>Maximum Seconds Delay:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={warmupSettings.maxDelaySeconds}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    updateWarmupSettings({
                      maxDelaySeconds: val,
                      minDelaySeconds: Math.min(val - 5, warmupSettings.minDelaySeconds),
                    })
                  }}
                  className="w-16 px-2 py-0.5 text-xs font-mono font-bold text-slate-900 border border-slate-200 rounded-md text-right focus:outline-none focus:ring-1 focus:ring-[#3382F9]"
                />
                <span className="text-[11px] text-slate-400">sec</span>
              </div>
            </div>
            <input
              type="range"
              min={10}
              max={180}
              step={1}
              value={warmupSettings.maxDelaySeconds}
              onChange={(e) => {
                const val = Number(e.target.value)
                updateWarmupSettings({
                  maxDelaySeconds: val,
                  minDelaySeconds: Math.min(val - 5, warmupSettings.minDelaySeconds),
                })
              }}
              className="w-full accent-[#3382F9] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Tight (10s)</span>
              <span>Spread (90s)</span>
              <span>Dispersed (180s)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Hourly Cap & Bounce Thresholds */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Hourly Cap Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#F79009]" />
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Hourly Speed Cap (Per Mailbox)
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={20}
                max={500}
                step={10}
                value={warmupSettings.hourlyCap}
                onChange={(e) => updateWarmupSettings({ hourlyCap: Number(e.target.value) })}
                className="w-20 px-2 py-0.5 text-xs font-mono font-bold text-slate-900 border border-slate-200 rounded-md text-right focus:outline-none focus:ring-1 focus:ring-[#F79009]"
              />
              <span className="text-[11px] text-slate-400 font-semibold">sends/hr</span>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Hard cap on dispatches per individual inbox per rolling 60-minute window.
          </p>

          <input
            type="range"
            min={20}
            max={350}
            step={10}
            value={warmupSettings.hourlyCap}
            onChange={(e) => updateWarmupSettings({ hourlyCap: Number(e.target.value) })}
            className="w-full accent-[#F79009] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>20/hr (Safe)</span>
            <span>180/hr (Balanced)</span>
            <span>350/hr (Aggressive)</span>
          </div>
        </div>

        {/* Max Bounces Circuit Breaker Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Bounce Circuit Break Threshold
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={2}
                max={20}
                value={warmupSettings.maxBouncesBeforeBreak}
                onChange={(e) => updateWarmupSettings({ maxBouncesBeforeBreak: Number(e.target.value) })}
                className="w-16 px-2 py-0.5 text-xs font-mono font-bold text-rose-600 border border-slate-200 rounded-md text-right focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
              <span className="text-[11px] text-slate-400 font-semibold">bounces</span>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Automatically pauses the blast engine if this many hard bounces occur consecutively.
          </p>

          <input
            type="range"
            min={2}
            max={15}
            step={1}
            value={warmupSettings.maxBouncesBeforeBreak}
            onChange={(e) => updateWarmupSettings({ maxBouncesBeforeBreak: Number(e.target.value) })}
            className="w-full accent-rose-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>2 (Strict)</span>
            <span>5 (Standard)</span>
            <span>15 (Permissive)</span>
          </div>
        </div>
      </div>

      {/* Sleep Hours & Timezone Scheduler */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Moon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Nighttime Sleep Hours (Prospect Local Time)
              </h3>
              <p className="text-xs text-slate-500">
                Suspends outbound campaigns outside normal business hours to prevent low open rates and complaints.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => updateWarmupSettings({ sleepHoursEnabled: !warmupSettings.sleepHoursEnabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              warmupSettings.sleepHoursEnabled ? 'bg-purple-600' : 'bg-slate-300'
            }`}
            role="switch"
            aria-checked={warmupSettings.sleepHoursEnabled}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                warmupSettings.sleepHoursEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {warmupSettings.sleepHoursEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-800 block">Sleep Starts (Quiet)</label>
              <input
                type="time"
                value={warmupSettings.sleepStart}
                onChange={(e) => updateWarmupSettings({ sleepStart: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-800 block">Resume Sending (Morning)</label>
              <input
                type="time"
                value={warmupSettings.sleepEnd}
                onChange={(e) => updateWarmupSettings({ sleepEnd: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-800 block">Target Time Zone</label>
              <select
                value={warmupSettings.sendTimeZone}
                onChange={(e) => updateWarmupSettings({ sendTimeZone: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="America/New_York">Eastern Time (US / New York)</option>
                <option value="America/Chicago">Central Time (US / Chicago)</option>
                <option value="America/Los_Angeles">Pacific Time (US / Los Angeles)</option>
                <option value="Europe/London">London Time (GMT / BST)</option>
                <option value="Europe/Paris">Central European Time (CET)</option>
                <option value="UTC">UTC Standard</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Ramp Schedule Curve Matrix */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Warmup Ramp Schedule Progression
            </h3>
            <p className="text-xs text-slate-500">
              Automatic daily quota escalation curve protecting domain IP reputation.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Ramp Length:</span>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[14, 21].map((steps) => (
                <button
                  key={steps}
                  type="button"
                  onClick={() => updateWarmupSettings({ dailyRampSteps: steps })}
                  className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    warmupSettings.dailyRampSteps === steps
                      ? 'bg-[#0A041A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {steps} Days
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Ramp Day Selector & Progress Meter */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-semibold">
              Current Ramp Schedule Day:
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={warmupSettings.dailyRampSteps}
                value={warmupSettings.currentRampDay}
                onChange={(e) => updateWarmupSettings({ currentRampDay: Math.min(warmupSettings.dailyRampSteps, Math.max(1, Number(e.target.value))) })}
                className="w-16 px-2 py-0.5 text-xs font-mono font-bold text-[#3382F9] border border-slate-200 rounded-md text-right focus:outline-none focus:ring-1 focus:ring-[#3382F9]"
              />
              <span className="text-[11px] font-mono text-slate-500">
                of {warmupSettings.dailyRampSteps} ({rampDays[warmupSettings.currentRampDay - 1]?.quota || 100} msgs/box max)
              </span>
            </div>
          </div>

          <input
            type="range"
            min={1}
            max={warmupSettings.dailyRampSteps}
            value={warmupSettings.currentRampDay}
            onChange={(e) => updateWarmupSettings({ currentRampDay: Number(e.target.value) })}
            className="w-full accent-[#3382F9] cursor-pointer"
          />
        </div>

        {/* Visual Daily Quota Curve Bars */}
        <div className="pt-2">
          <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5 h-20 items-end">
            {rampDays.map((step) => {
              const isPastOrCurrent = step.day <= warmupSettings.currentRampDay
              const isCurrent = step.day === warmupSettings.currentRampDay
              const maxQuota = rampDays[rampDays.length - 1].quota
              const heightPct = Math.max(15, Math.round((step.quota / maxQuota) * 100))

              return (
                <div
                  key={step.day}
                  onClick={() => updateWarmupSettings({ currentRampDay: step.day })}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                  title={`Day ${step.day}: ${step.quota} sends/day`}
                >
                  <div
                    className={`w-full rounded-md transition-all ${
                      isCurrent
                        ? 'bg-[#3382F9] shadow-sm ring-2 ring-[#3382F9]/40'
                        : isPastOrCurrent
                        ? 'bg-[#6DC786]'
                        : 'bg-slate-200 group-hover:bg-slate-300'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`text-[9px] font-mono ${
                      isCurrent ? 'font-bold text-[#3382F9]' : 'text-slate-400'
                    }`}
                  >
                    D{step.day}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
