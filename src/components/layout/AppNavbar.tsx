'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { DispatchLogo } from '@/components/brand/DispatchLogo'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Activity, Users, Send, ChartNoAxesCombined, Workflow, Settings, Menu, X, LogOut, ShieldCheck, Bot, Server, History } from 'lucide-react'

const navigation = [
  { label: 'Overview', href: '/', icon: Activity },
  { label: 'Verification', href: '/validator', icon: ShieldCheck },
  { label: 'Campaigns', href: '/campaigns', icon: Send },
  { label: 'Leads', href: '/leads', icon: Users },
  { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined },
  { label: 'Fleet', href: '/manage', icon: Server },
  { label: 'Automations', href: '/automations', icon: Workflow },
  { label: 'Agents', href: '/agents', icon: Bot },
  { label: 'Audit', href: '/audit', icon: History },
  { label: 'Settings', href: '/settings', icon: Settings },
]

export function AppNavbar() {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState<'profile' | 'navigation' | null>(null)
  const [user, setUser] = useState<{ email?: string; role?: string } | null>(null)
  const [isLoggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState(false)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (pathname === '/confirm-address' || pathname.startsWith('/visitor') || pathname === '/login') return
    const controller = new AbortController()
    fetch('/session', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!controller.signal.aborted) setUser(data?.user ?? null) })
      .catch(() => { if (!controller.signal.aborted) setUser(null) })
    return () => controller.abort()
  }, [pathname])

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(null)
    }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  async function logout() {
    setLoggingOut(true)
    setError(false)
    try {
      const res = await fetch('/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
      if (!res.ok) throw new Error()
      setUser(null)
      setOpen(null)
      router.replace('/login')
      router.refresh()
    } catch {
      setError(true)
    } finally {
      setLoggingOut(false)
    }
  }

  if (pathname === '/confirm-address' || pathname === '/login' || pathname.startsWith('/visitor') || user?.role === 'viewer') return null

  return (
    <header className="ops-nav">
      <div className="ops-container flex h-16 items-center justify-between gap-4" ref={menu}>
        <Link href="/" aria-label="Dispatch home" onClick={() => setOpen(null)}>
          <DispatchLogo height={21} title="" />
        </Link>

        <nav aria-label="Main" id="dispatch-navigation"
          className={open === 'navigation'
            ? 'absolute top-full inset-x-0 max-h-[calc(100dvh-4rem)] overflow-auto bg-card border-b shadow-lg grid grid-cols-2 gap-1 p-3 xl:contents'
            : 'hidden xl:flex items-center gap-0.5'}>
          {navigation.map(({ href, label, icon: Icon }, index) => (
            <Link key={href} href={href} className={'ops-nav-link' + (index === 5 ? ' xl:ml-2' : '')}
              onClick={() => setOpen(null)}
              aria-current={pathname === href || (href !== '/' && pathname.startsWith(href + '/')) ? 'page' : undefined}>
              <Icon size={16} aria-hidden className="xl:hidden" />
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <ThemeToggle />
          {user ? (
            <div className="relative">
              <button type="button" aria-label="Account menu" aria-expanded={open === 'profile'}
                onClick={() => setOpen(open === 'profile' ? null : 'profile')}
                className="size-8 bg-accent text-accent-foreground border rounded-full font-semibold text-xs uppercase">
                {user.email?.slice(0, 2) || '?'}
              </button>
              {open === 'profile' && (
                <div className="ops-panel absolute top-11 right-0 w-60 max-w-[75vw] p-4 space-y-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground capitalize">{user.role || 'Account'}</p>
                    <p className="break-all">{user.email}</p>
                  </div>
                  {error && <p role="alert" className="text-danger-strong">Sign out failed. Try again.</p>}
                  <button type="button" className="ops-button w-full" onClick={logout} disabled={isLoggingOut}>
                    <LogOut size={15} />{isLoggingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          ) : <Link href="/login" className="ops-link">Sign in</Link>}
          <button type="button" className="xl:hidden p-2" aria-label="Toggle navigation"
            aria-expanded={open === 'navigation'} aria-controls="dispatch-navigation"
            onClick={() => setOpen(open === 'navigation' ? null : 'navigation')}>
            {open === 'navigation' ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  )
}
