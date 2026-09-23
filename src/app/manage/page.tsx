'use client'

import React from 'react'
import Link from 'next/link'
import { MailboxFleetPanel } from '@/components/manage/MailboxFleetPanel'
import { Globe } from 'lucide-react'

export default function ManagePage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Mailbox Fleet</h1>
          <p className="text-xs text-slate-500 mt-1">
            Every sending mailbox across all sending domains, with its live warmup cap and today&apos;s sends.
          </p>
        </div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors self-start sm:self-auto"
        >
          <Globe className="w-3.5 h-3.5 text-[#3382F9]" />
          <span>Domain DNS checks</span>
        </Link>
      </div>

      <MailboxFleetPanel />
    </div>
  )
}
