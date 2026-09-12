'use client'

import React, { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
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
} from 'lucide-react'

export function AppNavbar() {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [hasNotification, setHasNotification] = useState(true)

  // Navigation routes matching Behance pill bar
  const navItems = [
    { label: 'Dashboard', href: '/', icon: LayoutDashboard },
    { label: 'Leads', href: '/leads', icon: Users },
    { label: 'Campaigns', href: '/campaigns', icon: Send },
    { label: 'Analytics', href: '/analytics', icon: BarChart3 },
    { label: 'Automations', href: '/automations', icon: GitFork },
    { label: 'Settings', href: '/settings', icon: Settings },
  ]

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/'
    return pathname.startsWith(href)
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
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search..."
              className="w-28 md:w-36 lg:w-44 pl-8 pr-2.5 py-1.5 bg-slate-100/80 hover:bg-slate-100 focus:bg-white border border-slate-200/60 focus:border-[#3382F9] rounded-full text-xs text-slate-800 placeholder-slate-400 focus:outline-none transition-all duration-150"
            />
          </div>

          {/* Language Selector Pill */}
          <div className="hidden md:flex items-center gap-1 px-2.5 py-1.5 bg-slate-100/80 hover:bg-slate-100 rounded-full text-xs font-medium text-slate-700 cursor-pointer border border-slate-200/50 transition-colors">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>ENG</span>
            <span className="text-[10px] text-slate-400">▾</span>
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

          {/* User Profile Avatar */}
          <div className="flex items-center gap-2 pl-1 sm:pl-2 border-l border-slate-200/80">
            <div className="relative cursor-pointer">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0A041A] to-[#3382F9] p-[1.5px] shadow-sm">
                <div className="w-full h-full rounded-full bg-white flex items-center justify-center font-bold text-xs text-slate-800 uppercase">
                  DF
                </div>
              </div>
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-[#6DC786] rounded-full ring-2 ring-white" />
            </div>
          </div>

          {/* Mobile Menu Toggle Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-full hover:bg-slate-100 text-slate-700 ml-1"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden mt-2 p-3 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-lg space-y-1 animate-in fade-in slide-in-from-top-2 duration-200">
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
      )}
    </header>
  )
}
