'use client'

import React, { useEffect, useMemo } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { WARMUP_START_CAP, WARMUP_TARGET_CAP, WARMUP_FLOOR_CAP } from '@/lib/warmup-guard'
import { Gauge, ShieldAlert, TrendingUp, Moon, CheckCircle2, AlertTriangle, Sliders } from 'lucide-react'

/** The ramp warmup-guard applies after each clean sending day: +20%, at least +5, up to the target. */
function nextCap(cap: number, target: number) {
  return Math.min(Math.max(Math.round(cap * 1.2), cap + 5), target)
}

/**
 * Settings → Warmup. Shows the warmup state the sender actually enforces
 * (mailbox_warmup) and the rules behind it. The previous tab had an editable
 * "Day 5 of 14" slider, a made-up 20 x 1.28^day curve, sleep hours nothing
 * enforced, and a Save that overwrote every running campaign's settings
 * (including its mailbox pool).
 */
export function WarmupThrottleTab() {
  const { mailboxes, mailboxWarmup, recentWarmupRollback, loadRealData } = useCampaignStore()

  useEffect(() => {
    loadRealData().catch((err) => console.warn('[warmup] load failed:', err))
  }, [loadRealData])

  const today = new Date().toISOString().slice(0, 10)
  const rows = useMemo(() => {
    const statusOf = new Map(mailboxes.map((m) => [m.email.toLowerCase(), m.status]))
    return mailboxWarmup
      .map((w) => ({ ...w, status: statusOf.get(w.mailbox.toLowerCase()) }))
      .filter((w) => w.status !== undefined)
      .sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused') || a.mailbox.localeCompare(b.mailbox))
  }, [mailboxes, mailboxWarmup])

  const sendingRows = rows.filter((r) => r.status !== 'paused')
  const startCap = sendingRows.length > 0 ? Math.min(...sendingRows.map((r) => r.daily_cap)) : WARMUP_START_CAP
  const target = sendingRows[0]?.target_cap || WARMUP_TARGET_CAP

  // Projection from today's lowest cap, assuming every day from here is clean.
  const projection = useMemo(() => {
    const points: Array<{ day: number; cap: number }> = [{ day: 0, cap: startCap }]
    let cap = startCap
    while (cap < target && points.length < 40) {
      cap = nextCap(cap, target)
      points.push({ day: points.length, cap })
    }
    return points
  }, [startCap, target])

  const mailboxCount = Math.max(1, sendingRows.length)

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Gauge className="w-4 h-4 text-warning" />
          <span>Warmup & Sending Safety</span>
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Each mailbox has its own daily cap. It grows only after a clean day of real sending and is cut after bounce or complaint spikes.
        </p>
      </div>

      {recentWarmupRollback?.occurred && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Daily cap cut{recentWarmupRollback.mailbox ? ` for ${recentWarmupRollback.mailbox}` : ''}
            {recentWarmupRollback.date ? ` (${new Date(recentWarmupRollback.date).toLocaleString()})` : ''}
            {recentWarmupRollback.oldCap !== undefined && recentWarmupRollback.newCap !== undefined
              ? `: ${recentWarmupRollback.oldCap} → ${recentWarmupRollback.newCap}/day`
              : ''}
            {recentWarmupRollback.bouncesYesterday !== undefined && recentWarmupRollback.sentYesterday !== undefined
              ? `, after ${recentWarmupRollback.bouncesYesterday.toLocaleString()} bounces/blocks against ${recentWarmupRollback.sentYesterday.toLocaleString()} sends the previous day.`
              : `. ${recentWarmupRollback.reason || ''}`}
          </span>
        </div>
      )}

      {/* Per-mailbox state */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Warmup state per mailbox</h3>
        {rows.length === 0 ? (
          <p className="text-xs text-slate-500">No mailboxes have a warmup schedule yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="py-2 pr-3">Mailbox</th>
                  <th className="py-2 pr-3">Day</th>
                  <th className="py-2 pr-3">Cap today</th>
                  <th className="py-2 pr-3">Sent today</th>
                  <th className="py-2 pr-3">Yesterday</th>
                  <th className="py-2 pr-3">Clean days</th>
                  <th className="py-2 pr-3">Next cap if clean</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {rows.map((r) => {
                  const paused = r.status === 'paused'
                  const sentToday = r.last_sent_date === today ? r.sent_today : 0
                  const bounces = r.bounces_yesterday || 0
                  const overThreshold = bounces > 0 && bounces / Math.max(1, r.sent_yesterday || 0) > 0.02
                  return (
                    <tr key={r.mailbox} className={paused ? 'opacity-60' : ''}>
                      <td className="py-2 pr-3 text-slate-800">
                        <span className="flex items-center gap-1.5">
                          {paused && <Moon className="w-3 h-3 text-slate-400" />}
                          {r.mailbox}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{r.ramp_day}</td>
                      <td className="py-2 pr-3 text-slate-900 font-semibold">
                        {r.daily_cap}
                        <span className="text-slate-400 font-normal"> / {r.target_cap}</span>
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{paused ? 'paused' : sentToday}</td>
                      <td className="py-2 pr-3 text-slate-700">
                        {r.sent_yesterday || 0} sent
                        <span className={overThreshold ? 'text-danger-strong' : 'text-slate-400'}> · {bounces} bounced</span>
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{r.consecutive_clean_days ?? 0}</td>
                      <td className="py-2 pr-3 text-slate-700">
                        {paused ? '—' : sentToday === 0 ? `${r.daily_cap} (holds until it sends)` : nextCap(r.daily_cap, r.target_cap)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ramp projection */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#3382F9]" />
              Ramp from today, if every day is clean
            </h3>
            <p className="text-xs text-slate-500">
              {startCap}/day → {target}/day per mailbox in {projection.length - 1} clean sending days
              {sendingRows.length > 0 && ` · ${sendingRows.length} sending mailboxes = ${startCap * sendingRows.length} → ${target * sendingRows.length}/day total`}
            </p>
          </div>
        </div>
        <div className="flex items-stretch gap-1 h-28">
          {projection.map((p) => (
            <div
              key={p.day}
              className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0"
              title={`+${p.day} days: ${p.cap}/day per mailbox, ${p.cap * mailboxCount}/day total`}
            >
              <span className="text-[9px] font-mono text-slate-500">{p.cap}</span>
              <div
                className={`w-full rounded-md ${p.day === 0 ? 'bg-[#3382F9]' : 'bg-[#6DC786]/60'}`}
                style={{ height: `${Math.max(6, Math.round((p.cap / target) * 70))}%` }}
              />
              <span className={`text-[9px] font-mono ${p.day === 0 ? 'font-bold text-[#3382F9]' : 'text-slate-400'}`}>
                {p.day === 0 ? 'now' : `+${p.day}`}
              </span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">
          A day with no sends doesn&apos;t count: the cap holds until the mailbox actually sends. More daily volume comes from more mailboxes and
          domains, not a higher ceiling.
        </p>
      </div>

      {/* Rules actually enforced */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500" />
          Safety rules the sender enforces
        </h3>
        <ul className="space-y-2 text-xs text-slate-600">
          {[
            `New mailboxes start at ${WARMUP_START_CAP}/day and grow about 20% per clean day to ${WARMUP_TARGET_CAP}/day (daily at 00:05 UTC).`,
            `If yesterday's bounce rate was over 2% or complaints over 0.1%, the cap is halved (never below ${WARMUP_FLOOR_CAP}/day).`,
            'Every 15 minutes, any running campaign whose bounce rate passes 2% is paused automatically.',
            'Unsubscribes and hard bounces are suppressed across every sending domain and re-checked right before each send.',
            'Paused mailboxes never send, including for campaigns queued before they were paused.',
          ].map((rule) => (
            <li key={rule} className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
        <Sliders className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <span>
          Pacing (seconds between emails, hourly limit) is set per campaign in step 4 of the campaign wizard, or from a campaign&apos;s Edit
          dialog. To change one mailbox&apos;s cap for today, use Mailboxes → Set today&apos;s cap.
        </span>
      </div>
    </div>
  )
}
