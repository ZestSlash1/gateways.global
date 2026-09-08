'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LiquidGlassWrapper } from './LiquidGlassWrapper'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  LayoutDashboard,
  Inbox,
  Flame,
  Settings,
  Radio,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react'

export function Sidebar() {
  const pathname = usePathname()
  const { isLive, setLaunchModalOpen } = useCampaignStore()

  const navItems = [
    { label: 'Overview', href: '/', icon: LayoutDashboard },
    { label: 'Manage Mailboxes', href: '/manage', icon: Inbox },
    { label: 'Warmup & Health', href: '/manage#health', icon: Flame },
  ]

  return (
    <aside className="fixed left-0 top-0 bottom-0 z-30 w-[240px]">
      <LiquidGlassWrapper
        cornerRadius={0}
        blurAmount={0.12}
        aberrationIntensity={1.8}
        elasticity={0.15}
        displacementScale={50}
        className="h-screen w-full flex flex-col justify-between border-r border-white/40 backdrop-blur-xl bg-white/60 p-4 shadow-[4px_0_24px_rgba(0,0,0,0.02)]"
      >
        <div className="flex flex-col gap-6">
          {/* Brand Header */}
          <div className="flex items-center justify-between px-2 pt-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white font-bold shadow-md shadow-indigo-500/20">
                <Radio className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <span className="font-semibold tracking-tight text-slate-900 text-base">
                  Gateways
                </span>
                <span className="text-[10px] block uppercase font-mono tracking-widest text-slate-500">
                  Global Infra
                </span>
              </div>
            </div>
            <div className="flex items-center">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                  isLive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 animate-pulse'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isLive ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {isLive ? 'LIVE' : 'WARMUP'}
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1.5">
            <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Navigation
            </div>
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.href

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                    <span>{item.label}</span>
                  </div>
                  {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
                </Link>
              )
            })}
          </nav>

          {/* Configuration Section */}
          <div className="flex flex-col gap-1.5">
            <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Control
            </div>
            <button
              onClick={() => setLaunchModalOpen(true)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-white/80 transition-colors w-full text-left"
            >
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-slate-500" />
                <span>Launch Controller</span>
              </div>
              <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono">
                Cmd+K
              </span>
            </button>
          </div>
        </div>

        {/* Footer info / Trust stamp */}
        <div className="flex flex-col gap-3 pt-4 border-t border-slate-200/60">
          <div className="bg-slate-50/80 rounded-xl p-2.5 border border-slate-200/50 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="text-[11px] leading-tight">
              <div className="font-semibold text-slate-800">SPF / DKIM / DMARC</div>
              <div className="text-slate-500 text-[10px]">100% Validated</div>
            </div>
          </div>
          <div className="flex items-center justify-between px-2 text-[11px] text-slate-500">
            <span>Domain: gateways.global</span>
            <span className="font-mono text-[10px]">v1.0.4</span>
          </div>
        </div>
      </LiquidGlassWrapper>
    </aside>
  )
}
