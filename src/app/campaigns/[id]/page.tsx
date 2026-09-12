'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ChevronLeft,
  CheckCircle2,
  Copy,
  Edit3,
  Download,
  RotateCw,
  ChevronDown,
  ExternalLink,
  PhoneCall,
  Mail,
  Users,
  ShieldCheck,
  Globe,
  Monitor,
  Smartphone,
  Tablet,
} from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'
import { CampaignPerformanceChart } from '@/components/dashboard/CampaignPerformanceChart'

export default function CampaignDetailPage() {
  const params = useParams()
  const router = useRouter()
  const { campaigns } = useCampaignStore()

  const campaignId = params.id as string
  const campaign = campaigns.find((c) => c.id === campaignId) || {
    id: campaignId,
    name: 'Winter Sale Launch',
    subject: "Don't miss our biggest winter sale — Call 1-888-420-9100 for instant VIP pricing",
    domain: 'mail.gateways.global',
    totalLeads: 18430,
    sentCount: 12430,
    deliveredCount: 12380,
    openedCount: 4748,
    repliedCount: 1615,
    bouncedCount: 50,
    status: 'completed' as const,
  }

  const [activeTab, setActiveTab] = useState<'overview' | 'content' | 'audience' | 'deliverability'>('overview')
  const [linkFilter, setLinkFilter] = useState<'opens' | 'unique' | 'crt' | 'share'>('unique')

  const topLinks = [
    {
      url: 'tel:+18884209100',
      label: 'Direct Callback: +1 (888) 420-9100',
      clicks: 1482,
      unique: 1148,
      crt: '17.2%',
      share: '58%',
      isPhone: true,
    },
    {
      url: 'https://example.com/winter-sale',
      label: 'https://example.com/winter-sale',
      clicks: 1126,
      unique: 1004,
      crt: '13.0%',
      share: '34%',
    },
    {
      url: 'https://example.com/shop-now',
      label: 'https://example.com/shop-now',
      clicks: 842,
      unique: 360,
      crt: '11.0%',
      share: '54%',
    },
    {
      url: 'https://example.com/product-collection',
      label: 'https://example.com/product-collection',
      clicks: 516,
      unique: 480,
      crt: '8.1%',
      share: '90%',
    },
  ]

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Campaign Meta */}
      <div className="dispatch-card p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push('/campaigns')}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  {campaign.name}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E8F8EE] text-[#2E8B57] border border-[#6DC786]/25">
                  <CheckCircle2 className="w-3 h-3" />
                  Completed
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sent on Jan 10, 2026 at 6:10 PM • <span className="font-semibold text-slate-700">{campaign.totalLeads.toLocaleString()} Audience</span>
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 shadow-xs transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500" />
              <span>Duplicate</span>
            </button>

            <button
              type="button"
              className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 shadow-xs transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5 text-slate-500" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              className="dispatch-pill-dark px-5 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-6 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'content', label: 'Content' },
                { id: 'audience', label: 'Audience' },
                { id: 'deliverability', label: 'Deliverability' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#0A041A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="px-3 py-1 bg-slate-50 border border-slate-200/70 rounded-full text-xs text-slate-700 font-medium flex items-center gap-1.5">
              <span>Last 30 days</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </div>
            <button
              type="button"
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
              title="Refresh telemetry"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 1: 4 Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Emails Sent */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Emails Sent</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">
                {campaign.sentCount.toLocaleString()}
              </span>
              <div className="text-[11px] font-bold text-[#2E8B57] mt-0.5">+6.3%</div>
            </div>
            <div className="text-xs font-bold text-[#3382F9] bg-[#EBF3FE] px-2 py-1 rounded-lg">
              12k+
            </div>
          </div>
        </div>

        {/* Open Rate */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Open Rate</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">38.2%</span>
              <div className="text-[11px] font-bold text-[#E11D48] mt-0.5">-2%</div>
            </div>
            <div className="text-xs font-bold text-[#D97706] bg-[#FEF4E6] px-2 py-1 rounded-lg">
              38.2%
            </div>
          </div>
        </div>

        {/* Click Rate */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Click Rate</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">13%</span>
              <div className="text-[11px] font-bold text-[#2E8B57] mt-0.5">+3%</div>
            </div>
            <div className="text-xs font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-1 rounded-lg">
              27.2% CRT
            </div>
          </div>
        </div>

        {/* Revenue */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Revenue</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">$1,240</span>
              <div className="text-[11px] font-bold text-[#2E8B57] mt-0.5">+12%</div>
            </div>
            <div className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg">
              1k+ Revenue
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Secondary Metrics & Campaign Performance Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Side: Conversion & Unsubscribes */}
        <div className="space-y-4">
          <div className="dispatch-card p-5">
            <div className="text-xs font-semibold text-slate-500 mb-2">Conversion Rate</div>
            <div className="flex items-end justify-between">
              <div>
                <span className="text-2xl font-bold text-slate-900">27%</span>
                <div className="text-[11px] font-bold text-[#E11D48] mt-0.5">-5%</div>
              </div>
              <div className="text-xs font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-1 rounded-lg">
                17.2%
              </div>
            </div>
          </div>

          <div className="dispatch-card p-5">
            <div className="text-xs font-semibold text-slate-500 mb-2">Unsubscribes</div>
            <div className="flex items-end justify-between">
              <div>
                <span className="text-2xl font-bold text-slate-900">48</span>
                <div className="text-[11px] font-bold text-[#E11D48] mt-0.5">+2%</div>
              </div>
              <div className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg">
                40+
              </div>
            </div>
          </div>

          {/* Callback Telemetry Banner */}
          <div className="dispatch-card p-5 bg-[#EBF3FE]/60 border-[#3382F9]/20">
            <div className="flex items-center gap-2 mb-2">
              <PhoneCall className="w-4 h-4 text-[#3382F9]" />
              <span className="text-xs font-bold text-slate-900">Direct Inbound Call Center</span>
            </div>
            <p className="text-xs text-slate-600 mb-3 leading-relaxed">
              <span className="font-bold text-[#3382F9]">1,482</span> recipients triggered instant click-to-call direct to toll-free desk.
            </p>
            <div className="text-[11px] font-mono bg-white px-2.5 py-1.5 rounded-lg border border-[#3382F9]/20 text-[#3382F9] font-bold">
              Primary: +1 (888) 420-9100
            </div>
          </div>
        </div>

        {/* Right Side: Performance Multi-Line Chart */}
        <div className="lg:col-span-2">
          <CampaignPerformanceChart />
        </div>
      </div>

      {/* Row 3: Top Link Clicked Table & Geo Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Link Clicked Table (2 Columns) */}
        <div className="lg:col-span-2 dispatch-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900 tracking-tight">
                Top Link Clicked
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Conversion ranking by link URL.
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-full text-[11px] font-semibold">
              {(['opens', 'unique', 'crt', 'share'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setLinkFilter(filter)}
                  className={`px-2.5 py-1 rounded-full capitalize transition-colors ${
                    linkFilter === filter
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {filter === 'unique' ? 'Unique Clicks' : filter.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold text-[10px] uppercase">
                  <th className="py-2.5 px-3">Link URL</th>
                  <th className="py-2.5 px-3 text-right">Click</th>
                  <th className="py-2.5 px-3 text-right">Unique Clicks</th>
                  <th className="py-2.5 px-3 text-right">CRT</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topLinks.map((link, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2 max-w-xs truncate">
                        {link.isPhone ? (
                          <div className="w-5 h-5 rounded-md bg-[#E8F8EE] text-[#2E8B57] flex items-center justify-center shrink-0">
                            <PhoneCall className="w-3 h-3" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                            <ExternalLink className="w-3 h-3" />
                          </div>
                        )}
                        <span className="font-medium text-slate-800 truncate">
                          {link.label}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-700">
                      {link.clicks.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-[#3382F9]">
                      {link.unique.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-800">
                      {link.crt}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-[#2E8B57]">
                      {link.share}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Side: Device & Geo Snapshot */}
        <div className="dispatch-card p-5 space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight mb-1">
              Delivery Breakdown
            </h3>
            <p className="text-[11px] text-slate-400 mb-4">
              Real-time platform distribution.
            </p>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="flex items-center gap-1 text-slate-600">
                    <Monitor className="w-3 h-3" /> Desktop
                  </span>
                  <span className="font-bold text-slate-900">52%</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                  <div className="w-[52%] bg-[#3382F9] rounded-full" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="flex items-center gap-1 text-slate-600">
                    <Smartphone className="w-3 h-3" /> Mobile
                  </span>
                  <span className="font-bold text-slate-900">27%</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                  <div className="w-[27%] bg-[#6DC786] rounded-full" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="flex items-center gap-1 text-slate-600">
                    <Tablet className="w-3 h-3" /> Tablet
                  </span>
                  <span className="font-bold text-slate-900">21%</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                  <div className="w-[21%] bg-[#F79009] rounded-full" />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 text-center">
            <Link
              href="/analytics"
              className="text-xs font-bold text-[#3382F9] hover:underline"
            >
              Open Full Telemetry Analytics →
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
