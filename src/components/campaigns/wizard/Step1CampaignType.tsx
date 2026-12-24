'use client'

import React from 'react'
import {
  PhoneCall,
  Rocket,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  HelpCircle,
  Clock,
  Flame,
} from 'lucide-react'
import type { CampaignType } from '@/lib/types/campaign-types'

export interface Step1CampaignTypeProps {
  campaignType: CampaignType
  setCampaignType: (type: CampaignType) => void
  campaignName: string
  setCampaignName: (name: string) => void
  campaignGoal: string
  setCampaignGoal: (goal: string) => void
  validationError?: string
}

interface CampaignTypeOption {
  id: CampaignType
  title: string
  subtitle: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string
  recommended?: boolean
}

const CAMPAIGN_OPTIONS: CampaignTypeOption[] = [
  {
    id: 'inbound-callback',
    title: 'Inbound Callback Outreach',
    subtitle: 'Direct-to-Phone Lead Generation',
    description:
      'Email that asks the recipient to call you. The phone number you enter in step 3 is added as plain text with a tel: link.',
    icon: PhoneCall,
  },
  {
    id: 'high-volume-blast',
    title: 'High-Volume Cold Blast',
    subtitle: 'Scaled Multi-Mailbox Blitz',
    description:
      'Cold email to a large list, sent round-robin from your mailbox pool. Volume is capped by each mailbox\'s warmup (20 to 150/day).',
    icon: Rocket,
  },
  {
    id: 'enterprise-leadgen',
    title: 'Enterprise Lead Gen',
    subtitle: 'Executive Multi-Touch Outreach',
    description:
      'Personalized outreach to a smaller list of decision makers, using merge fields from your CSV columns.',
    icon: ShieldCheck,
  },
  {
    id: 'newsletter',
    title: 'Newsletter & Announcements',
    subtitle: 'High-Deliverability Broadcast',
    description: 'Updates or announcements to people who opted in.',
    icon: Sparkles,
  },
]

export function Step1CampaignType({
  campaignType,
  setCampaignType,
  campaignName,
  setCampaignName,
  campaignGoal,
  setCampaignGoal,
  validationError,
}: Step1CampaignTypeProps) {
  return (
    <div className="space-y-8">
      {/* Step Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-[#3382F9]/10 text-[#3382F9] border border-[#3382F9]/20">
            Step 1 of 4
          </span>
          <span className="text-xs text-slate-400 font-medium">Campaign Foundation</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 mt-2">
          Select Campaign Strategy & Goal
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl">
          The type is a label for your own reference; it doesn&apos;t change how mail is sent. (The cards used to show
          made-up benchmark numbers.)
        </p>
      </div>

      {/* Validation Alert */}
      {validationError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Campaign Name & Goal Inputs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs">
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1.5">
            Campaign Name <span className="text-danger-strong">*</span>
          </label>
          <input
            type="text"
            value={campaignName}
            onChange={(e) => setCampaignName(e.target.value)}
            placeholder="e.g. Q3 Fintech VP Callback Outreach"
            className="w-full px-4 py-2.5 rounded-2xl text-xs sm:text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 transition-all font-medium"
          />
          <span className="text-[11px] text-slate-400 mt-1 block">
            Used for internal analytics and mailbox grouping.
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1.5">
            Primary Objective / Goal
          </label>
          <input
            type="text"
            value={campaignGoal}
            onChange={(e) => setCampaignGoal(e.target.value)}
            placeholder="e.g. Book 35 direct triage phone consultations"
            className="w-full px-4 py-2.5 rounded-2xl text-xs sm:text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 transition-all font-medium"
          />
          <span className="text-[11px] text-slate-400 mt-1 block">
            For your reference only; saved with this draft in this browser.
          </span>
        </div>
      </div>

      {/* 4 Campaign Type Cards */}
      <div className="space-y-3">
        <label className="block text-xs font-bold text-slate-800">
          Select Campaign Architecture:
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CAMPAIGN_OPTIONS.map((opt) => {
            const Icon = opt.icon
            const isSelected = campaignType === opt.id

            return (
              <div
                key={opt.id}
                onClick={() => setCampaignType(opt.id)}
                className={`relative p-6 rounded-3xl border-2 transition-all cursor-pointer flex flex-col justify-between group ${
                  isSelected
                    ? 'bg-gradient-to-b from-white to-blue-50/30 border-[#3382F9] shadow-xl shadow-[#3382F9]/10 ring-2 ring-[#3382F9]/20'
                    : 'bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-md'
                }`}
              >
                {/* Recommended Badge */}
                {opt.recommended && (
                  <div className="absolute -top-3 left-6">
                    <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-[10px] font-extrabold bg-[#3382F9] text-white shadow-sm">
                      <Flame className="w-3 h-3 text-amber-300" />
                      <span>{opt.badge}</span>
                    </span>
                  </div>
                )}

                {/* Selection Check Circle */}
                <div className="absolute top-5 right-5">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                      isSelected
                        ? 'bg-[#3382F9] text-white shadow-sm'
                        : 'border-2 border-slate-200 group-hover:border-slate-400 text-transparent'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>

                <div>
                  {/* Icon & Title */}
                  <div className="flex items-center gap-3 mb-3">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[#3382F9] text-white shadow-md shadow-[#3382F9]/20'
                          : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                        {opt.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 font-medium">{opt.subtitle}</p>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    {opt.description}
                  </p>
                </div>

              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
