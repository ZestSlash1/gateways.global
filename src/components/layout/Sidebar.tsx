'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LiquidGlassWrapper } from './LiquidGlassWrapper'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import {
  LayoutDashboard,
  Inbox,
  Flame,
  Radio,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
  Send,
  Square,
  LogOut,
  LogIn,
  Bot,
} from 'lucide-react'

interface SidebarContentProps {
  onNavigate?: () => void
}

export function SidebarContent({ onNavigate }: SidebarContentProps = {}) {
  const pathname = usePathname()
  const router = useRouter()
  const { isLive, setLaunchModalOpen, campaigns, pauseCampaign } = useCampaignStore()
  const [currentHash, setCurrentHash] = useState('')
  const [currentUser, setCurrentUser] = useState<{ email?: string; role?: string } | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  useEffect(() => {
    fetch('/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) setCurrentUser(data.user)
      })
      .catch(() => {})
  }, [pathname])

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      await fetch('/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
    } catch {
      // ignore
    }
    setIsLoggingOut(false)
    onNavigate?.()
    router.push('/login')
    router.refresh()
  }

  useEffect(() => {
    setCurrentHash(window.location.hash)
    const onHashChange = () => setCurrentHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const runningCampaigns = campaigns.filter((c) => c.status === 'running')
  const isBlasting = runningCampaigns.length > 0

  const navItems = [
    {
      label: 'Overview',
      href: '/',
      icon: LayoutDashboard,
      isActive: pathname === '/',
    },
    {
      label: 'Campaigns & Blasting',
      href: '/campaigns',
      icon: Send,
      isActive: pathname === '/campaigns' || pathname.startsWith('/campaigns/'),
      badge: isBlasting ? 'LIVE' : undefined,
    },
    {
      label: 'Mailbox Fleet',
      href: '/manage',
      icon: Inbox,
      isActive: pathname === '/manage' && currentHash !== '#health',
    },
    {
      label: 'Warmup & Health',
      href: '/manage#health',
      icon: Flame,
      isActive: pathname === '/manage' && currentHash === '#health',
    },
    {
      label: 'Audit Log',
      href: '/audit',
      icon: ShieldCheck,
      isActive: pathname === '/audit' || pathname.startsWith('/audit/'),
    },
    {
      label: 'Agents',
      href: '/agents',
      icon: Bot,
      isActive: pathname === '/agents',
    },
  ]

  if (currentUser?.role === 'viewer' || pathname.startsWith('/visitor')) {
    return null
  }

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col gap-5">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2 pt-2">
          <Link
            href="/"
            onClick={() => onNavigate?.()}
            className="flex items-center gap-2.5 group"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white font-bold shadow-md shadow-indigo-500/20 group-hover:scale-105 transition-transform">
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
          </Link>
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

        {/* Prominent Emergency Halt Control (When active blast is running) */}
        {isBlasting && (
          <div className="rounded-xl border border-rose-200/90 bg-rose-50/95 p-3 shadow-sm transition-all duration-200">
            <div className="flex items-center justify-between gap-1.5 mb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600" />
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-800 font-mono">
                  Active Blast
                </span>
              </div>
              <span className="text-[10px] font-mono text-rose-700 font-semibold bg-rose-100/90 px-1.5 py-0.5 rounded">
                {runningCampaigns.length} running
              </span>
            </div>
            <div className="text-[11px] font-medium text-rose-800 truncate mb-2">
              {runningCampaigns[0]?.name || 'Broadcasting now'}
            </div>
            <button
              type="button"
              onClick={() => {
                runningCampaigns.forEach((c) => pauseCampaign(c.id))
                onNavigate?.()
              }}
              className="w-full py-1.5 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Emergency Halt</span>
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex flex-col gap-1.5">
          <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Navigation
          </div>
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = item.isActive

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => onNavigate?.()}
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
                <div className="flex items-center gap-1.5">
                  {item.badge && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-100 text-emerald-700 border border-emerald-300 animate-pulse'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                      {item.badge}
                    </span>
                  )}
                  {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
                </div>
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
            type="button"
            onClick={() => {
              setLaunchModalOpen(true)
              onNavigate?.()
            }}
            className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-white/80 transition-colors w-full text-left cursor-pointer"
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

      {/* Footer info & User Auth Profile */}
      <div className="flex flex-col gap-2.5 pt-3 border-t border-slate-200/60 mt-auto">
        {currentUser ? (
          <div className="bg-white/80 rounded-xl p-2.5 border border-slate-200/60 flex items-center justify-between gap-2 shadow-xs">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-slate-800 truncate">
                {currentUser.email || 'operator@gateways.global'}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold">
                  {currentUser.role || 'Operator'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
              title="Log Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            onClick={() => onNavigate?.()}
            aria-label="Log in to your Dispatch account"
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-[#0A041A] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Log In</span>
          </Link>
        )}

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
    </div>
  )
}

export function MobileDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        open={open}
        side="left"
        className="w-[280px] sm:w-[300px] p-0 overflow-hidden bg-white/90 backdrop-blur-2xl border-r border-white/60 shadow-2xl"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation Menu</SheetTitle>
          <SheetDescription>Gateways Global navigation menu</SheetDescription>
        </SheetHeader>
        <div className="h-full w-full p-4 overflow-y-auto">
          <SidebarContent onNavigate={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function Sidebar() {
  const pathname = usePathname()
  if (pathname.startsWith('/visitor')) {
    return null
  }

  return (
    <aside className="hidden lg:block fixed left-0 top-0 bottom-0 z-30 w-[240px]">
      <LiquidGlassWrapper
        cornerRadius={0}
        blurAmount={0.12}
        aberrationIntensity={1.8}
        elasticity={0.15}
        displacementScale={50}
        className="h-screen w-full flex flex-col justify-between border-r border-white/40 backdrop-blur-xl bg-white/60 p-4 shadow-[4px_0_24px_rgba(0,0,0,0.02)]"
      >
        <SidebarContent />
      </LiquidGlassWrapper>
    </aside>
  )
}
