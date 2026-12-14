'use client'

import React, { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { DispatchSymbol } from '@/components/brand/DispatchLogo'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Terminal,
} from 'lucide-react'

// Client-side Supabase client initialization
function getBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  if (!url || !anonKey) return null
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  })
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTarget = searchParams.get('redirect') || searchParams.get('next') || '/campaigns/new'

  const [authMode, setAuthMode] = useState<'password' | 'magic-link'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(
    searchParams.get('error') || null
  )
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const isDev = process.env.NODE_ENV === 'development'

  // Submit handler for Password login
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMessage(null)
    setSuccessMessage(null)

    try {
      const supabase = getBrowserSupabase()

      if (!supabase) {
        // If Supabase credentials are not configured in client environment
        if (isDev) {
          // In development mode, auto-fall back to dev login
          await handleDevLogin()
          return
        }
        throw new Error('Supabase configuration is missing. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.')
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error || !data.session) {
        throw new Error(error?.message || 'Authentication failed. Please verify your credentials.')
      }

      // Synchronize session token to server-side HttpOnly cookies
      const sessionRes = await fetch('/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          maxAge: data.session.expires_in,
        }),
      })

      if (!sessionRes.ok) {
        const body = await sessionRes.json().catch(() => ({}))
        throw new Error(body.error || 'Failed to establish secure server session.')
      }

      // Successful redirect
      router.push(redirectTarget)
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign in failed.'
      setErrorMessage(msg)
    } finally {
      setLoading(false)
    }
  }

  // Submit handler for Magic Link OTP
  const handleMagicLinkLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMessage(null)
    setSuccessMessage(null)

    try {
      const supabase = getBrowserSupabase()
      if (!supabase) {
        throw new Error('Supabase credentials are not configured for magic link authentication.')
      }

      const redirectUrl = `${window.location.origin}/callback?next=${encodeURIComponent(
        redirectTarget
      )}`

      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectUrl,
        },
      })

      if (error) {
        throw new Error(error.message)
      }

      setSuccessMessage(
        `Magic login link sent to ${email}. Please check your inbox to access the console.`
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not send magic link.'
      setErrorMessage(msg)
    } finally {
      setLoading(false)
    }
  }

  // Quick dev sandbox login
  const handleDevLogin = async () => {
    setLoading(true)
    setErrorMessage(null)

    try {
      const res = await fetch('/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dev_login' }),
      })

      if (!res.ok) {
        throw new Error('Dev login request was rejected.')
      }

      router.push(redirectTarget)
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Dev mock login failed.'
      setErrorMessage(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-md mx-auto">
      {/* Behance Specular Dark Glass Container */}
      <div className="relative rounded-[28px] bg-[#0A041A] border border-white/10 p-6 sm:p-8 shadow-[0_24px_50px_-12px_rgba(10,4,26,0.6)] overflow-hidden text-white">
        {/* Ambient background glows */}
        <div className="absolute -top-24 -left-24 w-56 h-56 bg-[#3382F9]/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-56 h-56 bg-[#F79009]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Brand Header */}
        <div className="relative z-10 flex flex-col items-center text-center space-y-3 pb-6 border-b border-white/10">
          {/* neon.css repaints this card with the brand gradient in dark mode, so the
              gradient mark only works in light mode; dark mode gets the white mono mark. */}
          <DispatchSymbol size={96} tone="gradient" className="dark:hidden" />
          <DispatchSymbol size={96} tone="mono" className="hidden dark:block text-white" />
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-white/10 text-white border border-white/15">
              <ShieldCheck className="w-3 h-3 text-[#6DC786]" />
              Enterprise Telemetry & RBAC
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white pt-1">
              Sign in to Dispatch
            </h1>
            <p className="text-xs text-slate-400">
              Bulk email delivery gateway & real-time inbound telemetry
            </p>
          </div>
        </div>

        {/* Tab Switcher: Password vs Magic Link */}
        <div className="relative z-10 mt-6 p-1 bg-white/[0.06] rounded-full border border-white/10 flex items-center">
          <button
            type="button"
            onClick={() => {
              setAuthMode('password')
              setErrorMessage(null)
              setSuccessMessage(null)
            }}
            className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-full transition-all duration-200 ${
              authMode === 'password'
                ? 'bg-[#3382F9] text-white shadow-md shadow-[#3382F9]/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('magic-link')
              setErrorMessage(null)
              setSuccessMessage(null)
            }}
            className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-full transition-all duration-200 flex items-center justify-center gap-1 ${
              authMode === 'magic-link'
                ? 'bg-[#3382F9] text-white shadow-md shadow-[#3382F9]/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3 text-[#F79009]" />
            Magic Link
          </button>
        </div>

        {/* Feedback Alerts */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2.5 animate-in fade-in duration-150"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-start gap-2.5 animate-in fade-in duration-150"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Auth Forms */}
        <div className="relative z-10 mt-5">
          {authMode === 'password' ? (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-slate-300"
                >
                  Work Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Mail className="w-4 h-4 text-slate-500" />
                  </div>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@gateways.global"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-white/[0.04] hover:bg-white/[0.06] focus:bg-white/[0.08] border border-white/10 focus:border-[#3382F9] focus:ring-1 focus:ring-[#3382F9] rounded-xl text-xs text-white placeholder-slate-500 transition-all duration-150 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('magic-link')
                      setErrorMessage(null)
                    }}
                    className="text-[11px] text-[#3382F9] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Lock className="w-4 h-4 text-slate-500" />
                  </div>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-10 py-2.5 bg-white/[0.04] hover:bg-white/[0.06] focus:bg-white/[0.08] border border-white/10 focus:border-[#3382F9] focus:ring-1 focus:ring-[#3382F9] rounded-xl text-xs text-white placeholder-slate-500 transition-all duration-150 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-gradient-to-r from-[#3382F9] to-[#1E40AF] hover:from-[#2563EB] hover:to-[#1D4ED8] disabled:opacity-50 text-white font-semibold text-xs rounded-full shadow-lg shadow-[#3382F9]/25 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Authenticate Console</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleMagicLinkLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="magic-link-email"
                  className="block text-xs font-medium text-slate-300"
                >
                  Work Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Mail className="w-4 h-4 text-slate-500" />
                  </div>
                  <input
                    id="magic-link-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@gateways.global"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-white/[0.04] hover:bg-white/[0.06] focus:bg-white/[0.08] border border-white/10 focus:border-[#3382F9] focus:ring-1 focus:ring-[#3382F9] rounded-xl text-xs text-white placeholder-slate-500 transition-all duration-150 outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-400 pt-0.5">
                  We will send a one-click magic sign-in link to your corporate inbox.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-gradient-to-r from-[#3382F9] to-[#1E40AF] hover:from-[#2563EB] hover:to-[#1D4ED8] disabled:opacity-50 text-white font-semibold text-xs rounded-full shadow-lg shadow-[#3382F9]/25 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending magic link...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#F79009]" />
                    <span>Send Magic Link</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Development Quick Mock Login Sandbox */}
          {isDev && (
            <div className="mt-6 pt-5 border-t border-white/10">
              <div className="p-3 rounded-2xl bg-[#F79009]/10 border border-[#F79009]/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#F79009] flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" />
                    Development Sandbox
                  </span>
                  <span className="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-[#F79009]/20 text-[#F79009]">
                    Local Dev
                  </span>
                </div>
                <p className="text-[10px] text-slate-300 leading-normal">
                  Supabase credentials unconfigured or testing locally? Bypass authentication with mock Admin session:
                </p>
                <button
                  type="button"
                  onClick={handleDevLogin}
                  disabled={loading}
                  className="w-full py-1.5 px-3 bg-white/10 hover:bg-white/20 text-white font-medium text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Quick Dev Login (Admin Role)</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#F79009]" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Security / Compliance Micro-Badges */}
        <div className="relative z-10 mt-6 pt-4 border-t border-white/10 flex items-center justify-center gap-3 text-[10px] text-slate-400">
          <span>TLS 1.3 Encrypted</span>
          <span>•</span>
          <span>RBAC Enforced</span>
          <span>•</span>
          <span>SOC2 Type II Ready</span>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-8">
      <Suspense
        fallback={
          <div className="flex items-center justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-[#3382F9]" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  )
}
