'use client'

import React, { useEffect, useState } from 'react'
import { Globe, Server, Gauge, Bot, Inbox, ChartNoAxesCombined } from 'lucide-react'
import { PostmasterPanel } from './PostmasterPanel'
import { DomainsDnsTab } from '@/components/settings/DomainsDnsTab'
import { SmtpRelaysTab } from '@/components/settings/SmtpRelaysTab'
import { WarmupThrottleTab } from '@/components/settings/WarmupThrottleTab'
import { SeedInboxesTab } from '@/components/settings/SeedInboxesTab'
import { AiOllamaTab } from '@/components/settings/AiOllamaTab'
import { useCampaignStore } from '@/lib/campaign-store'

type SettingsTab = 'domains' | 'relays' | 'warmup' | 'seeds' | 'ai' | 'postmaster'

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('domains')
  const { mailboxes, totalWarmupCap, loadRealData } = useCampaignStore()
  const [domainCount, setDomainCount] = useState<number | null>(null)
  const [domains, setDomains] = useState<string[]>([])
  const [issue, setIssue] = useState('')
  const [seedCount, setSeedCount] = useState<number | null>(null)

  useEffect(() => {
    loadRealData().catch(() => setIssue('Mailbox information unavailable.'))
    if (window.location.hash === '#postmaster') setActiveTab('postmaster')
    fetch('/api/domains?view=names', { cache: 'no-store' })
      .then((res) => res.json())
      .then(body => {
        if (!body?.ok) throw new Error()
        setDomainCount(body.domains.length)
        setDomains(body.domains.map((row: { domain: string }) => row.domain))
      })
      .catch(() => setIssue('Could not load sending domains.'))
    fetch('/api/seeds', { cache: 'no-store' })
      .then((res) => res.json())
      .then(body => {
        if (!body?.ok) throw new Error()
        setSeedCount(body.seeds.length)
      })
      .catch(() => setIssue('Could not load seed inboxes.'))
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
    { id: 'postmaster', label: 'Postmaster', icon: ChartNoAxesCombined },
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
    <div className="ops-page">
      <div className="ops-heading">
        <div><h1>Sending infrastructure</h1>
          <p>Manage sending domains, authentication, warmup limits and placement tests.</p>
        </div>
      </div>

      <div className="ops-panel p-1.5 flex items-center gap-1 overflow-x-auto scrollbar-none">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id

          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive} onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                isActive ? 'bg-primary text-primary-foreground' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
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
        {issue && <p role="alert" className="ops-notice mb-4" data-tone="warning">{issue} Refresh to retry.</p>}
        {activeTab === 'postmaster' && <PostmasterPanel domains={domains}/>}
        {activeTab === 'domains' && <DomainsDnsTab />}
        {activeTab === 'relays' && <SmtpRelaysTab />}
        {activeTab === 'warmup' && <WarmupThrottleTab />}
        {activeTab === 'seeds' && <SeedInboxesTab />}
        {activeTab === 'ai' && <AiOllamaTab />}
      </div>
    </div>
  )
}
