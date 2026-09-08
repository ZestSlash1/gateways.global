'use client'

import { ManageTable } from '@/components/dashboard/ManageTable'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Server,
  ShieldCheck,
  Flame,
  Plus,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react'

export default function ManagePage() {
  const { domain, rampDay } = useCampaignStore()

  return (
    <div className="space-y-6">
      {/* Manage Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Mailbox Fleet Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Orchestrate sender identities, rotation strategies, and DNS authentication records for{' '}
            <span className="font-semibold text-slate-700 font-mono">{domain}</span>.
          </p>
        </div>

        <button className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors self-start sm:self-auto">
          <Plus className="w-3.5 h-3.5" />
          <span>Connect Mailbox</span>
        </button>
      </div>

      {/* Fleet Overview Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="card-opaque p-5 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Connected Accounts</span>
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Server className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">5 / 12</div>
          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
            <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
              100% Healthy
            </Badge>
            <span>7 standby slots</span>
          </div>
        </Card>

        <Card className="card-opaque p-5 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Warmup Activity</span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">Stage {rampDay}</div>
          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
            <span className="text-emerald-600 font-medium">99.4%</span>
            <span>peer reply simulation</span>
          </div>
        </Card>

        <Card className="card-opaque p-5 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Combined Quota</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">1,300 / day</div>
          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
            <span>Ramping to 5,000 / day</span>
          </div>
        </Card>
      </div>

      {/* Main Mailbox Table */}
      <ManageTable />

      {/* DNS Records Matrix */}
      <Card className="card-opaque p-6 rounded-2xl space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Domain DNS Verification Records
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cryptographic signatures and policy configurations detected on root nameservers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">SPF Record</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-[11px] font-mono text-slate-600 truncate">
              v=spf1 include:_spf.google.com ~all
            </div>
            <span className="text-[10px] text-emerald-700 font-medium block">
              Lookup count: 3 of 10 max
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">DKIM 2048-bit</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-[11px] font-mono text-slate-600 truncate">
              google._domainkey.{domain}
            </div>
            <span className="text-[10px] text-emerald-700 font-medium block">
              Key length verified: 2048 bit RSA
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">DMARC Policy</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-[11px] font-mono text-slate-600 truncate">
              v=DMARC1; p=reject; rua=mailto:dmarc@{domain}
            </div>
            <span className="text-[10px] text-emerald-700 font-medium block">
              Enforcement: Strict Quarantine & Reject
            </span>
          </div>
        </div>
      </Card>
    </div>
  )
}
