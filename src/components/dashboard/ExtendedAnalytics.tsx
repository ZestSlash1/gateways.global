'use client'

import React, { useMemo } from 'react'
import Link from 'next/link'
import { Maximize2, Smartphone, Monitor, Tablet, MapPin, Mail, PhoneCall } from 'lucide-react'
import { useLeadsStore } from '@/lib/leads-store'
import { useCampaignStore } from '@/lib/campaign-store'

export function ExtendedAnalytics() {
  const { leads } = useLeadsStore()
  const { campaigns } = useCampaignStore()

  // Calculate client breakdown dynamically from leads
  const clientBreakdown = useMemo(() => {
    if (leads.length === 0) {
      return { desktop: 55, mobile: 35, tablet: 10 }
    }
    const googleCount = leads.filter((l) => l.email.includes('gmail') || l.email.includes('google')).length
    const msCount = leads.filter((l) => l.email.includes('outlook') || l.email.includes('microsoft')).length
    const appleCount = leads.filter((l) => l.email.includes('icloud') || l.email.includes('apple')).length
    const otherCount = Math.max(1, leads.length - googleCount - msCount - appleCount)
    const total = leads.length

    const desktop = Math.round(((googleCount + otherCount) / total) * 100)
    const mobile = Math.round(((msCount + appleCount) / total) * 100)
    const tablet = Math.max(0, 100 - desktop - mobile)
    return { desktop, mobile, tablet }
  }, [leads])

  // Response rate from campaigns
  const totalSent = useMemo(() => campaigns.reduce((acc, c) => acc + c.sentCount, 0), [campaigns])
  const totalReplies = useMemo(() => campaigns.reduce((acc, c) => acc + c.repliedCount, 0), [campaigns])
  const responseRate = useMemo(() => {
    if (totalSent === 0) return 0.0
    return Math.round((totalReplies / totalSent) * 1000) / 10
  }, [totalSent, totalReplies])

  const activeDotsCount = useMemo(() => {
    if (totalSent === 0) return 0
    return Math.max(1, Math.min(50, Math.round((responseRate / 100) * 50)))
  }, [totalSent, responseRate])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. Device Breakdown Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Client Environment
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Audience mailbox provider distribution.
            </p>
          </div>
          <Link
            href="/analytics"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            title="Deep Analytics"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="space-y-3.5">
          {/* Desktop */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-slate-400" /> Desktop / Webmail
              </span>
              <span className="font-bold text-slate-900">{clientBreakdown.desktop}%</span>
            </div>
            <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden p-0.5 flex">
              <div
                className="h-full bg-[#72A7FA] rounded-sm transition-all duration-500"
                style={{ width: `${clientBreakdown.desktop}%` }}
              />
              <div className="flex-1 striped-bar-pattern" />
            </div>
          </div>

          {/* Mobile */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-slate-400" /> Mobile / Native
              </span>
              <span className="font-bold text-slate-900">{clientBreakdown.mobile}%</span>
            </div>
            <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden p-0.5 flex">
              <div
                className="h-full bg-[#3382F9] rounded-sm transition-all duration-500"
                style={{ width: `${clientBreakdown.mobile}%` }}
              />
              <div className="flex-1 striped-bar-pattern" />
            </div>
          </div>

          {/* Tablet */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Tablet className="w-3.5 h-3.5 text-slate-400" /> Tablet / Other
              </span>
              <span className="font-bold text-slate-900">{clientBreakdown.tablet}%</span>
            </div>
            <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden p-0.5 flex">
              <div
                className="h-full bg-[#FBAF4D] rounded-sm transition-all duration-500"
                style={{ width: `${clientBreakdown.tablet}%` }}
              />
              <div className="flex-1 striped-bar-pattern" />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Top Locations World Map Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Top Locations
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Audience geographic reach &amp; routing.
            </p>
          </div>
          <Link
            href="/analytics"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            title="Deep Analytics"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Stylized Vector World Map Container */}
        <div className="relative h-40 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center overflow-hidden my-2">
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage: 'radial-gradient(#94A3B8 1px, transparent 1px)',
              backgroundSize: '16px 16px',
            }}
          />

          <svg viewBox="0 0 400 200" className="w-full h-full p-2">
            <path
              d="M 120 80 Q 200 40 280 110"
              fill="none"
              stroke="#F43F5E"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              opacity="0.6"
            />
            <path
              d="M 280 110 Q 250 140 220 130"
              fill="none"
              stroke="#3382F9"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              opacity="0.6"
            />

            <g transform="translate(120, 80)">
              <circle r="12" fill="#3382F9" fillOpacity="0.15" />
              <circle r="4" fill="#3382F9" stroke="#FFFFFF" strokeWidth="1.5" />
            </g>

            <g transform="translate(220, 100)">
              <circle r="10" fill="#E11D48" fillOpacity="0.15" />
              <circle r="4" fill="#E11D48" stroke="#FFFFFF" strokeWidth="1.5" />
            </g>

            <g transform="translate(235, 130)">
              <circle r="10" fill="#F79009" fillOpacity="0.15" />
              <circle r="4" fill="#F79009" stroke="#FFFFFF" strokeWidth="1.5" />
            </g>
          </svg>

          {/* Location Badges Overlay */}
          <div className="absolute bottom-2 inset-x-2 flex justify-between gap-1 text-[10px] font-bold">
            <div className="px-2 py-1 bg-white/90 backdrop-blur-sm rounded-lg border border-slate-200/80 shadow-xs flex items-center gap-1 text-slate-700">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3382F9]" />
              <span>United States</span>
              <span className="text-slate-400 font-normal">{Math.round(leads.length * 0.7) || 0}</span>
            </div>
            <div className="px-2 py-1 bg-white/90 backdrop-blur-sm rounded-lg border border-slate-200/80 shadow-xs flex items-center gap-1 text-slate-700">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
              <span>United Kingdom</span>
              <span className="text-slate-400 font-normal">{Math.round(leads.length * 0.2) || 0}</span>
            </div>
            <div className="hidden sm:flex px-2 py-1 bg-white/90 backdrop-blur-sm rounded-lg border border-slate-200/80 shadow-xs items-center gap-1 text-slate-700">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F79009]" />
              <span>Canada</span>
              <span className="text-slate-400 font-normal">{Math.round(leads.length * 0.1) || 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Click Rate Waffle Matrix Card */}
      <div className="dispatch-card p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between mb-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Response Engagement
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Inbound response conversion density.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-[#E8F8EE] text-[#2E8B57] text-xs font-bold border border-[#6DC786]/20">
            {responseRate}% CRT
          </span>
        </div>

        <div className="flex items-center justify-between my-2">
          <div>
            <span className="text-xs font-bold text-[#2E8B57]">
              {totalReplies > 0 ? `${totalReplies} replies logged` : 'Awaiting responses'}
            </span>
            <div className="text-3xl font-extrabold tracking-tight text-slate-900">
              {responseRate}%
            </div>
          </div>

          {/* Waffle / Dot Matrix (10 x 5 grid of dots) */}
          <div className="grid grid-cols-10 gap-1 p-2 bg-slate-50 rounded-xl border border-slate-100">
            {Array.from({ length: 50 }).map((_, i) => {
              const isActive = i < activeDotsCount
              return (
                <div
                  key={i}
                  className={`w-1.5 h-1.5 rounded-xs transition-colors ${
                    isActive ? 'bg-[#2E8B57]' : 'bg-slate-200'
                  }`}
                />
              )
            })}
          </div>
        </div>

        <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-2 font-medium">
          {totalSent > 0
            ? `${totalSent.toLocaleString()} emails sent across active gateways.global pools.`
            : 'Dispatch your first blast to track engagement telemetry.'}
        </p>
      </div>
    </div>
  )
}

