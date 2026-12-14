'use client'

import React, { useEffect, useState } from 'react'
import { Globe, Server, Gauge, Bot, Inbox, Settings as SettingsIcon } from 'lucide-react'
import { DomainsDnsTab } from '@/components/settings/DomainsDnsTab'
import { SmtpRelaysTab } from '@/components/settings/SmtpRelaysTab'
import { WarmupThrottleTab } from '@/components/settings/WarmupThrottleTab'
import { SeedInboxesTab } from '@/components/settings/SeedInboxesTab'
import { AiOllamaTab } from '@/components/settings/AiOllamaTab'
import { useCampaignStore } from '@/lib/campaign-store'

type SettingsTab = 'domains' | 'relays' | 'warmup' | 'seeds' | 'ai'

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('domains')
  const { mailboxes, totalWarmupCap, loadRealData } = useCampaignStore()
  const [domainCount, setDomainCount] = useState<number | null>(null)
  const [seedCount, setSeedCount] = useState<number | null>(null)

  useEffect(() => {
    loadRealData().catch((err) => console.warn('[settings] load failed:', err))
    fetch('/api/domains?view=names', { cache: 'no-store' })
      .then((res) => res.json())
      .then((body) => body?.ok && setDomainCount(body.domains.length))
      .catch(() => {})
    fetch('/api/seeds', { cache: 'no-store' })
      .then((res) => res.json())
      .then((body) => body?.ok && setSeedCount(body.seeds.length))
      .catch(() => {})
  }, [loadRealData])

  const sendingCount = mailboxes.filter((m) => m.status !== 'paused').length

  // Badges come from live data (they were hardcoded "5 Active" / "Day 5 / 14").
  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }> = [
    {
      id: 'domains',
      label: 'Domains & DNS',
      icon: Globe,
      badge: domainCount === null ? undefined : `${domainCount} domain${domainCount === 1 ? '' : 's'}`,
    },
    {
      id: 'relays',
      label: 'Mailboxes',
      icon: Server,
      badge: mailboxes.length > 0 ? `${sendingCount} sending` : undefined,
    },
    {
      id: 'warmup',
      label: 'Warmup & Safety',
      icon: Gauge,
      badge: mailboxes.length > 0 ? `${totalWarmupCap}/day` : undefined,
    },
    {
      id: 'seeds',
      label: 'Seed Inboxes',
      icon: Inbox,
      badge: seedCount === null ? undefined : `${seedCount} seed${seedCount === 1 ? '' : 's'}`,
    },
    {
      id: 'ai',
      label: 'AI Copilot',
      icon: Bot,
    },
  ]

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-xl bg-[#0A041A] text-white shadow-xs">
          <SettingsIcon className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Sending Infrastructure</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Sending domains and their DNS, mailboxes, warmup limits, external seed inboxes, and the AI copilot.
          </p>
        </div>
      </div>

      <div className="bg-white/90 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-1 overflow-x-auto scrollbar-none">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                isActive ? 'bg-[#0A041A] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full transition-colors ${
                    isActive ? 'bg-white/20 text-white font-bold' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="min-w-0">
        {activeTab === 'domains' && <DomainsDnsTab />}
        {activeTab === 'relays' && <SmtpRelaysTab />}
        {activeTab === 'warmup' && <WarmupThrottleTab />}
        {activeTab === 'seeds' && <SeedInboxesTab />}
        {activeTab === 'ai' && <AiOllamaTab />}
      </div>
    </div>
  )
}
