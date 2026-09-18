'use client'

import React, { useState, useEffect } from 'react'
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
  const { campaigns, loadRealData } = useCampaignStore()

  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  const campaignId = params.id as string
  const campaign = campaigns.find((c) => c.id === campaignId) || {
    id: campaignId,
    name: 'Campaign ' + campaignId.slice(0, 8),
    subject: '',
    domain: 'gateways.global',
    totalLeads: 0,
    sentCount: 0,
    deliveredCount: 0,
    openedCount: 0,
    repliedCount: 0,
    bouncedCount: 0,
    status: 'draft' as const,
    createdAt: new Date().toISOString(),
  }

  const sentCount = campaign.sentCount || 0
  const deliveredCount = campaign.deliveredCount || 0
  const openedCount = campaign.openedCount || 0
  const repliedCount = campaign.repliedCount || 0
  const bouncedCount = campaign.bouncedCount || 0
  const totalLeads = campaign.totalLeads || 0

  const openRateFormatted = deliveredCount > 0
    ? ((openedCount / deliveredCount) * 100).toFixed(1) + '%'
    : '0.0%'

  const clickRateFormatted = deliveredCount > 0
    ? ((repliedCount / deliveredCount) * 100).toFixed(1) + '%'
    : '0.0%'

  const conversionRateFormatted = sentCount > 0
    ? ((repliedCount / sentCount) * 100).toFixed(1) + '%'
    : '0.0%'

  const bounceRateFormatted = sentCount > 0
    ? ((bouncedCount / sentCount) * 100).toFixed(1) + '%'
    : '0.0%'

  const percentOfListSent = totalLeads > 0
    ? Math.min(100, Math.round((sentCount / totalLeads) * 100)) + '%'
    : '0%'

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
                {campaign.status === 'running' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EBF3FE] text-[#3382F9] border border-[#3382F9]/25 animate-pulse">
                    <RotateCw className="w-3 h-3 animate-spin" />
                    Sending
                  </span>
                ) : campaign.status === 'paused' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    Paused
                  </span>
                ) : campaign.status === 'completed' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E8F8EE] text-[#2E8B57] border border-[#6DC786]/25">
                    <CheckCircle2 className="w-3 h-3" />
                    Completed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                    Draft
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Created on {campaign.createdAt ? new Date(campaign.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'recently'} • <span className="font-semibold text-slate-700">{totalLeads.toLocaleString()} Target Fleet</span>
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
              <span>Live Telemetry</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </div>
            <button
              type="button"
              onClick={() => loadRealData()}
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
                {sentCount.toLocaleString()}
              </span>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                {sentCount > 0 ? `${percentOfListSent} of target fleet` : '0 sends dispatched'}
              </div>
            </div>
            <div className="text-xs font-bold text-[#3382F9] bg-[#EBF3FE] px-2 py-1 rounded-lg">
              {totalLeads > 0 ? `${totalLeads.toLocaleString()} Leads` : '0 Leads'}
            </div>
          </div>
        </div>

        {/* Open Rate */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Open Rate</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">{openRateFormatted}</span>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                {openedCount.toLocaleString()} opens recorded
              </div>
            </div>
            <div className="text-xs font-bold text-[#D97706] bg-[#FEF4E6] px-2 py-1 rounded-lg">
              {openRateFormatted}
            </div>
          </div>
        </div>

        {/* Click Rate */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Click Rate</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">{clickRateFormatted}</span>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                {repliedCount.toLocaleString()} unique interactions
              </div>
            </div>
            <div className="text-xs font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-1 rounded-lg">
              {clickRateFormatted} CRT
            </div>
          </div>
        </div>

        {/* Revenue */}
        <div className="dispatch-card p-5">
          <div className="text-xs font-semibold text-slate-500 mb-2">Revenue</div>
          <div className="flex items-end justify-between">
            <div>
              <span className="text-2xl font-bold text-slate-900">$0</span>
              <div className="text-[11px] font-semibold text-slate-500 mt-0.5">Direct conversion attribution</div>
            </div>
            <div className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg">
              $0.00 / lead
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
                <span className="text-2xl font-bold text-slate-900">{conversionRateFormatted}</span>
                <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                  {repliedCount} responded / {sentCount} sent
                </div>
              </div>
              <div className="text-xs font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-1 rounded-lg">
                {conversionRateFormatted}
              </div>
            </div>
          </div>

          <div className="dispatch-card p-5">
            <div className="text-xs font-semibold text-slate-500 mb-2">Bounced & Unsubscribed</div>
            <div className="flex items-end justify-between">
              <div>
                <span className="text-2xl font-bold text-slate-900">{bouncedCount.toLocaleString()}</span>
                <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                  {bounceRateFormatted} bounce rate
                </div>
              </div>
              <div className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg">
                {bouncedCount > 0 ? `${bouncedCount} suppressed` : 'Clean list'}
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
              <span className="font-bold text-[#3382F9]">{repliedCount.toLocaleString()}</span> {sentCount > 0 ? 'recipients engaged or triggered inbound inquiry.' : 'recipients engaged so far.'}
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
                {sentCount === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-1">
                        <Mail className="w-5 h-5 text-slate-300" />
                        <span className="text-xs font-medium">No link clicks or telemetry recorded yet.</span>
                        <span className="text-[11px] text-slate-400">Activity will populate here once emails are opened and clicked.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  topLinks.map((link, idx) => (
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
                  ))
                )}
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

            {sentCount === 0 ? (
              <div className="py-8 text-center text-slate-400">
                <Globe className="w-5 h-5 mx-auto text-slate-300 mb-1" />
                <div className="text-xs font-medium">Awaiting delivery events</div>
                <div className="text-[11px] text-slate-400">Client devices will populate on dispatch</div>
              </div>
            ) : (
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
            )}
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
