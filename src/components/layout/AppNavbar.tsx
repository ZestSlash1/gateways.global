'use client'

import React, { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { DispatchLogo } from '@/components/brand/DispatchLogo'
import {
  LayoutDashboard,
  Users,
  Send,
  BarChart3,
  GitFork,
  Settings,
  Search,
  Globe,
  Bell,
  Menu,
  X,
  Sparkles,
  LogOut,
  LogIn,
  User as UserIcon,
  ShieldCheck,
  Bot,
} from 'lucide-react'

export function AppNavbar() {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [hasNotification, setHasNotification] = useState(true)
  const [currentUser, setCurrentUser] = useState<{ email?: string; role?: string } | null>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  // Navigation routes matching Behance pill bar
  const navItems = [
    { label: 'Dashboard', href: '/', icon: LayoutDashboard },
    { label: 'Leads', href: '/leads', icon: Users },
    { label: 'Campaigns', href: '/campaigns', icon: Send },
    { label: 'Analytics', href: '/analytics', icon: BarChart3 },
    { label: 'Automations', href: '/automations', icon: GitFork },
    { label: 'Agents', href: '/agents', icon: Bot },
    { label: 'Settings', href: '/settings', icon: Settings },
  ]

  // Close menus on route change
  useEffect(() => {
    setMobileMenuOpen(false)
    setUserMenuOpen(false)
  }, [pathname])

  // Check current session
  useEffect(() => {
    fetch('/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setCurrentUser(data.user)
        } else {
          setCurrentUser(null)
        }
      })
      .catch(() => {})
  }, [pathname])

  // Close profile dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.profile-menu-container')) {
        setUserMenuOpen(false)
      }
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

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
    setUserMenuOpen(false)
    setIsLoggingOut(false)
    router.push('/login')
    router.refresh()
  }

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  if (pathname.startsWith('/visitor') || currentUser?.role === 'viewer') {
    return null
  }

  return (
    <header className="sticky top-3 z-50 w-full px-3 sm:px-6 max-w-7xl mx-auto">
      <nav className="bg-white/95 backdrop-blur-md rounded-full border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(10,4,26,0.06)] px-4 sm:px-5 py-2 flex items-center justify-between transition-all duration-200">
        {/* Left: Brand Logo */}
        <Link href="/" className="shrink-0 flex items-center group">
          <DispatchLogo size="sm" />
        </Link>

        {/* Center: Desktop Navigation Pills */}
        <div className="hidden lg:flex items-center gap-1 bg-slate-100/70 p-1 rounded-full border border-slate-200/50">
          {navItems.map((item) => {
            const active = isActive(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all duration-200 flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0A041A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <span>{item.label}</span>
              </Link>
            )
          })}
        </div>

        {/* Right: Search, Language, Notification & User Avatar */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Quick Search */}
          <div className="hidden sm:flex items-center relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search..."
              aria-label="Search"
              className="w-28 md:w-36 lg:w-44 pl-8 pr-2.5 py-1.5 bg-slate-100/80 hover:bg-slate-100 focus:bg-white border border-slate-200/60 focus:border-[#3382F9] rounded-full text-xs text-slate-800 placeholder-slate-400 focus:outline-none transition-all duration-150"
            />
          </div>

          {/* Language Selector Pill */}
          <div className="hidden md:flex items-center gap-1 px-2.5 py-1.5 bg-slate-100/80 hover:bg-slate-100 rounded-full text-xs font-medium text-slate-700 cursor-pointer border border-slate-200/50 transition-colors">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>ENG</span>
            <span className="text-[10px] text-slate-500">▾</span>
          </div>

          {/* Notification Bell */}
          <button
            type="button"
            onClick={() => setHasNotification(!hasNotification)}
            className="relative p-1.5 rounded-full hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {hasNotification && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-[#F79009] rounded-full ring-2 ring-white animate-pulse" />
            )}
          </button>

          {/* User Profile Avatar & Dropdown Menu */}
          <div className="relative profile-menu-container flex items-center gap-2 pl-1 sm:pl-2 border-l border-slate-200/80">
            {currentUser ? (
              <button
                type="button"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="relative cursor-pointer group focus:outline-none"
                title="Account Menu"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0A041A] to-[#3382F9] p-[1.5px] shadow-sm group-hover:scale-105 transition-transform">
                  <div className="w-full h-full rounded-full bg-white flex items-center justify-center font-bold text-[11px] text-slate-800 uppercase">
                    {currentUser.email ? currentUser.email.slice(0, 2).toUpperCase() : 'OP'}
                  </div>
                </div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-[#6DC786] rounded-full ring-2 ring-white" />
              </button>
            ) : (
              <Link
                href="/login"
                aria-label="Log in to your Dispatch account"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0A041A] text-white text-xs font-semibold rounded-full hover:bg-slate-800 transition-colors shadow-xs"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Log In</span>
              </Link>
            )}

            {/* Desktop Profile Dropdown Popover */}
            {userMenuOpen && currentUser && (
              <div className="absolute right-0 top-11 z-50 w-56 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-2 px-2 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3 py-2 border-b border-slate-100">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                      Signed In As
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 text-[9px] font-bold uppercase">
                      {currentUser.role || 'Operator'}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {currentUser.email || 'operator@gateways.global'}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span className="text-[10px] text-emerald-700 font-medium">Session Active</span>
                  </div>
                </div>

                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isLoggingOut ? 'Logging out...' : 'Log Out'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-full hover:bg-slate-100 text-slate-700 ml-1 cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden mt-2 p-3 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-lg space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.href)
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#0A041A] text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </div>

          {/* Mobile Profile & Logout Section */}
          <div className="pt-2 border-t border-slate-200/70 px-1">
            {currentUser ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-2 text-xs">
                  <span className="font-semibold text-slate-800 truncate">
                    {currentUser.email || 'operator@gateways.global'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase">
                    {currentUser.role || 'Operator'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isLoggingOut ? 'Logging out...' : 'Log Out'}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                aria-label="Log in to your Dispatch account"
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#0A041A] text-white text-xs font-semibold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Log In</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
