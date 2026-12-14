'use client'

import React from 'react'
import { MailboxFleetPanel } from '@/components/manage/MailboxFleetPanel'
import { Server } from 'lucide-react'

/**
 * Settings → Mailboxes. Previously a separate client-only "relay fleet" with
 * no real mailboxes, a hardcoded 98.8% deliverability index and a simulated
 * ping; now the same live mailbox data the sender uses.
 */
export function SmtpRelaysTab() {
  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Server className="w-4 h-4 text-[#3382F9]" />
          <span>Sending Mailboxes</span>
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Mailboxes on this server&apos;s mail host. Campaigns rotate across the mailboxes you select, each capped by its own warmup
          schedule.
        </p>
      </div>
      <MailboxFleetPanel />
    </div>
  )
}
