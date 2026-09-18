'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { ManageTable } from '@/components/dashboard/ManageTable'
import { ConnectMailboxModal } from '@/components/manage/ConnectMailboxModal'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Server,
  ShieldCheck,
  Flame,
  Plus,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  XCircle,
} from 'lucide-react'

interface DnsRecordItem {
  id: string
  type: 'SPF' | 'DKIM' | 'DMARC' | 'MX'
  host: string
  expectedValue: string
  currentValue: string
  status: 'valid' | 'invalid'
  description: string
}

export default function ManagePage() {
  const { domain, rampDay, mailboxes } = useCampaignStore()

  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false)
  const [isRefreshingDNS, setIsRefreshingDNS] = useState(false)
  const [dnsValidated, setDnsValidated] = useState(true)
  const [refreshedTimestamp, setRefreshedTimestamp] = useState<string | null>(null)
  const [dnsRecords, setDnsRecords] = useState<DnsRecordItem[]>([
    {
      id: 'rec-spf',
      type: 'SPF',
      host: '@',
      expectedValue: 'v=spf1 mx ~all',
      currentValue: 'v=spf1 mx ~all',
      status: 'valid',
      description: 'SPF record authorized on authoritative nameserver.',
    },
    {
      id: 'rec-dkim',
      type: 'DKIM',
      host: 'dkim._domainkey',
      expectedValue: 'v=DKIM1; k=rsa; p=...',
      currentValue: 'v=DKIM1;k=rsa;t=s;s=email;p=MIIBIjANBgkq...',
      status: 'valid',
      description: 'DKIM 2048-bit RSA key active on nameservers.',
    },
    {
      id: 'rec-dmarc',
      type: 'DMARC',
      host: '_dmarc',
      expectedValue: 'v=DMARC1; p=quarantine; rua=mailto:postmaster@gateways.global',
      currentValue: 'v=DMARC1; p=quarantine; rua=mailto:postmaster@gateways.global; adkim=r; aspf=r',
      status: 'valid',
      description: 'Strict quarantine and reporting policy enforced.',
    },
    {
      id: 'rec-mx',
      type: 'MX',
      host: '@',
      expectedValue: '10 mx.gateways.global',
      currentValue: '10 mx.gateways.global',
      status: 'valid',
      description: 'Inbound MX mail exchanger configured.',
    },
  ])

  const activeCount = mailboxes.filter((m) => m.status === 'active' || m.status === 'warming').length
  const totalLimit = mailboxes.reduce((acc, m) => acc + m.dailyLimit, 0)

  const fetchDnsVerification = useCallback(async (targetDomain: string) => {
    setIsRefreshingDNS(true)
    try {
      const res = await fetch(`/api/dns/verify?domain=${encodeURIComponent(targetDomain || 'gateways.global')}`)
      if (res.ok) {
        const data = await res.json()
        if (data.records && Array.isArray(data.records) && data.records.length > 0) {
          setDnsRecords(data.records)
          setDnsValidated(data.status === 'verified')
        }
      }
    } catch (err) {
      console.error('DNS live query error:', err)
    } finally {
      setIsRefreshingDNS(false)
      setRefreshedTimestamp(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      )
    }
  }, [])

  useEffect(() => {
    fetchDnsVerification(domain || 'gateways.global')
  }, [domain, fetchDnsVerification])

  const handleRefreshDNS = () => {
    fetchDnsVerification(domain || 'gateways.global')
  }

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
            <span className="font-semibold text-slate-700 font-mono">{domain || 'gateways.global'}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsConnectModalOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer self-start sm:self-auto"
        >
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
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">
            {mailboxes.length} / 12
          </div>
          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
            <Badge
              variant="outline"
              className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
            >
              100% Healthy
            </Badge>
            <span>{Math.max(0, 12 - mailboxes.length)} standby slots</span>
          </div>
        </Card>

        <Card id="health" className="card-opaque p-5 rounded-2xl scroll-mt-6">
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
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900">
            {totalLimit.toLocaleString()} / day
          </div>
          <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
            <span>{activeCount} active senders ramping to 5,000 / day</span>
          </div>
        </Card>
      </div>

      {/* Main Mailbox Table */}
      <ManageTable />

      {/* DNS Records Matrix */}
      <Card className="card-opaque p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Domain DNS Verification Records
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cryptographic signatures and policy configurations detected on root nameservers.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {dnsValidated ? (
              <Badge
                variant="outline"
                className="text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200 flex items-center gap-1 py-1 px-2.5 font-medium"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>All {dnsRecords.length} Records Validated</span>
                {refreshedTimestamp && (
                  <span className="text-emerald-600/75 text-[10px] ml-1">({refreshedTimestamp})</span>
                )}
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[11px] bg-amber-50 text-amber-700 border-amber-200 flex items-center gap-1 py-1 px-2.5 font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>DNS Attention Needed</span>
                {refreshedTimestamp && (
                  <span className="text-amber-600/75 text-[10px] ml-1">({refreshedTimestamp})</span>
                )}
              </Badge>
            )}

            <button
              type="button"
              onClick={handleRefreshDNS}
              disabled={isRefreshingDNS}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${isRefreshingDNS ? 'animate-spin text-indigo-600' : ''}`}
              />
              <span>{isRefreshingDNS ? 'Querying Nameservers...' : 'Refresh DNS Records'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {dnsRecords.map((rec) => {
            const isValid = rec.status === 'valid'
            return (
              <div
                key={rec.id}
                className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-1.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{rec.type} Record</span>
                    {isValid ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">Host: {rec.host}</div>
                  <div
                    className="text-[11px] font-mono text-slate-700 mt-1 truncate bg-white/70 px-2 py-1 rounded border border-slate-200/60"
                    title={rec.currentValue}
                  >
                    {rec.currentValue}
                  </div>
                </div>
                <span className="text-[10px] text-slate-500 font-medium block pt-1 border-t border-slate-200/50">
                  {rec.description}
                </span>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Connect Mailbox Modal Dialog */}
      <ConnectMailboxModal
        open={isConnectModalOpen}
        onOpenChange={setIsConnectModalOpen}
      />
    </div>
  )
}
