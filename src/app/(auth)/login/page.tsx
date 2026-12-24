'use client'

import React, { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { loginDestination } from '@/lib/login-destination'
import { DispatchSymbol } from '@/components/brand/DispatchLogo'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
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
  const redirectTarget = loginDestination(searchParams.get('redirect') || searchParams.get('next'))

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

  const byPassword = authMode === 'password'
  const field = 'w-full bg-background text-foreground border border-input rounded-md py-2.5 pl-10 pr-10 text-base sm:text-sm'
  return (
    <section className="ops-panel mx-auto w-full max-w-md p-6 sm:p-8" aria-labelledby="login-title">
      <div className="flex items-center gap-3">
        <DispatchSymbol size={40} tone="mono" className="text-primary" />
        <h1 id="login-title" className="text-2xl font-semibold tracking-tight">Sign in to Dispatch</h1>
      </div>
      <div role="group" aria-label="Sign-in method" className="mt-7 flex gap-1 rounded-lg bg-muted p-1">
        {(['password', 'magic-link'] as const).map(mode => (
          <button
            type="button"
            key={mode}
            disabled={loading}
            aria-pressed={authMode === mode}
            onClick={() => {
              setAuthMode(mode)
              setShowPassword(false)
              setErrorMessage(null)
              setSuccessMessage(null)
            }}
            className="min-h-10 flex-1 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
          >
            {mode === 'password' ? 'Password' : 'Magic link'}
          </button>
        ))}
      </div>

      <form className="mt-6 space-y-5" onSubmit={byPassword ? handlePasswordLogin : handleMagicLinkLogin}>
        <div>
          <label className="text-sm font-medium" htmlFor="login-email">Work email</label>
          <div className="relative mt-1.5">
            <Mail aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="login-email" name="email" type="email" autoComplete="email" required
              value={email} onChange={e => setEmail(e.target.value)} className={field} />
          </div>
        </div>
        {byPassword ? (
          <div>
            <label className="text-sm font-medium" htmlFor="login-password">Password</label>
            <div className="relative mt-1.5">
              <Lock aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input id="login-password" name="password" type={showPassword ? 'text' : 'password'}
                autoComplete="current-password" required value={password}
                onChange={e => setPassword(e.target.value)} className={field} />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Use the link in your email to sign in without a password.</p>
        )}
        {errorMessage && (
          <div role="alert" data-tone="danger" className="ops-notice flex gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />{errorMessage}
          </div>
        )}
        {successMessage && (
          <div role="status" data-tone="success" className="ops-notice flex gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />{successMessage}
          </div>
        )}
        <button type="submit" disabled={loading} className="ops-button w-full min-h-11" data-variant="primary">
          {loading && <Loader2 className="size-4 animate-spin" />}
          {byPassword ? (loading ? 'Signing in…' : 'Sign in') : (loading ? 'Sending link…' : 'Send magic link')}
          {!loading && <ArrowRight size={16} />}
        </button>
      </form>
      {isDev && (
        <button type="button" disabled={loading} onClick={handleDevLogin} className="ops-button mt-6 w-full">
          Quick Dev Login (Admin Role)
        </button>
      )}
    </section>
  )
}

export default function LoginPage() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center py-8">
      <Suspense
        fallback={
          <div className="flex items-center justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  )
}
