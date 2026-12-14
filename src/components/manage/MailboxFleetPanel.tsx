'use client'

import React, { useEffect, useState } from 'react'
import { ManageTable } from '@/components/dashboard/ManageTable'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'
import { Card } from '@/components/ui/card'
import { useCampaignStore } from '@/lib/campaign-store'
import { WARMUP_TARGET_CAP } from '@/lib/warmup-guard'
import { Server, Flame, Gauge, Plus } from 'lucide-react'

/** Clean days for a cap to grow from `cap` to `target` at +20%/day (min +5). */
function daysToTarget(cap: number, target: number): number {
  let days = 0
  let c = cap
  while (c < target && days < 365) {
    c = Math.min(Math.max(Math.round(c * 1.2), c + 5), target)
    days += 1
  }
  return days
}

/**
 * Real mailbox fleet: counts, today's capacity and the per-mailbox table,
 * all from mailboxes + mailbox_warmup. Shared by /manage and Settings.
 */
export function MailboxFleetPanel() {
  const { mailboxes, archivedMailboxes, totalWarmupCap, warmupSentToday, loadRealData } = useCampaignStore()
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false)

  useEffect(() => {
    loadRealData().catch((err) => console.warn('[mailboxes] load failed:', err))
  }, [loadRealData])

  const sending = mailboxes.filter((m) => m.status !== 'paused')
  const paused = mailboxes.length - sending.length
  const sendingDomains = Array.from(new Set(sending.map((m) => m.email.split('@')[1]))).sort()
  const lowestCap = sending.length > 0 ? Math.min(...sending.map((m) => m.dailyLimit)) : 0
  const target = sending.find((m) => m.targetCap)?.targetCap || WARMUP_TARGET_CAP
  const maxDay = sending.reduce((max, m) => Math.max(max, m.rampDay || 0), 0)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="card-opaque p-5 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Sending mailboxes</span>
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Server className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">
            {sending.length}
            <span className="text-xs font-normal text-slate-400">
              {' '}
              sending · {paused} paused{archivedMailboxes.length > 0 ? ` · ${archivedMailboxes.length} archived` : ''}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 truncate" title={sendingDomains.join(', ')}>
            {sendingDomains.length > 0 ? `From ${sendingDomains.join(', ')}` : 'No mailbox is sending'}
          </p>
        </Card>

        <Card className="card-opaque p-5 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Today&apos;s capacity</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <Gauge className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">
            {warmupSentToday.toLocaleString()}
            <span className="text-xs font-normal text-slate-400"> / {totalWarmupCap.toLocaleString()} sent</span>
          </div>
          <div className="mt-2 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full"
              style={{ width: `${totalWarmupCap > 0 ? Math.min(100, Math.round((warmupSentToday / totalWarmupCap) * 100)) : 0}%` }}
            />
          </div>
        </Card>

        <Card id="health" className="card-opaque p-5 rounded-2xl scroll-mt-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Warmup</span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">
            {sending.length > 0 ? `Day ${maxDay}` : '—'}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {sending.length > 0
              ? lowestCap >= target
                ? `All sending mailboxes at the ${target}/day ceiling`
                : `~${daysToTarget(lowestCap, target)} clean sending days until every mailbox reaches ${target}/day`
              : 'Resume or add a mailbox to start warming'}
          </p>
        </Card>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setIsConnectModalOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create mailbox</span>
        </button>
      </div>

      <ManageTable />

      <ConnectMailboxModal open={isConnectModalOpen} onOpenChange={setIsConnectModalOpen} />
    </div>
  )
}
