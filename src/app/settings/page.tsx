'use client'

import React, { useState } from 'react'
import {
  Globe,
  Server,
  Gauge,
  Bot,
  Settings as SettingsIcon,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react'
import { DomainsDnsTab } from '@/components/settings/DomainsDnsTab'
import { SmtpRelaysTab } from '@/components/settings/SmtpRelaysTab'
import { WarmupThrottleTab } from '@/components/settings/WarmupThrottleTab'
import { AiOllamaTab } from '@/components/settings/AiOllamaTab'

type SettingsTab = 'domains' | 'relays' | 'warmup' | 'ai'

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('domains')

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }> = [
    {
      id: 'domains',
      label: 'Domains & DNS Verification',
      icon: Globe,
      badge: 'Live DNS',
    },
    {
      id: 'relays',
      label: 'Mailbox Fleet & SMTP Relays',
      icon: Server,
      badge: '5 Active',
    },
    {
      id: 'warmup',
      label: 'Warmup & Safety Throttle',
      icon: Gauge,
      badge: 'Day 5 / 14',
    },
    {
      id: 'ai',
      label: 'AI Copilot & Ollama',
      icon: Bot,
      badge: 'llama3.2',
    },
  ]

  return (
    <div className="space-y-6 pb-12">
      {/* Settings Page Title & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-[#0A041A] text-white shadow-xs">
              <SettingsIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Bulk Dispatch & Infrastructure Engine
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Orchestrate authenticated domains, sender pools, anti-spam delay jitter, and local neural intelligence.
              </p>
            </div>
          </div>
        </div>

        {/* Global Deliverability Health Badge */}
        <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-2xl border border-slate-200/80 shadow-xs self-start sm:self-auto">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-bold text-slate-800">Fleet Health:</span>
          <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            99.2% Pristine
          </span>
        </div>
      </div>

      {/* Behance-Styled Glass Pill Navigation Bar */}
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
                isActive
                  ? 'bg-[#0A041A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full transition-colors ${
                    isActive
                      ? 'bg-white/20 text-white font-bold'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Tab Panels */}
      <div className="min-w-0">
        {activeTab === 'domains' && <DomainsDnsTab />}
        {activeTab === 'relays' && <SmtpRelaysTab />}
        {activeTab === 'warmup' && <WarmupThrottleTab />}
        {activeTab === 'ai' && <AiOllamaTab />}
      </div>
    </div>
  )
}
