'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { loginDestination } from '@/lib/login-destination'
import { Loader2 } from 'lucide-react'

/**
 * Auth callback for magic links and OAuth.
 *
 * This is a client page, not a server route, on purpose: Supabase's email magic
 * links come back through GoTrue's /verify, which returns the session in the URL
 * *fragment* (`#access_token=...`) for the implicit flow. A fragment never
 * reaches the server, so the old server route only ever saw "no code" and bounced
 * every magic-link sign-in to /login with "Missing authorization code". The
 * browser SDK reads the fragment (and a PKCE `?code`, and an OTP `?token_hash`)
 * itself; we then hand the tokens to /session so the server gets its HttpOnly
 * cookies, exactly like password login does.
 */
function getBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anonKey) return null
  // Same storage as the login page (localStorage) so a PKCE code-verifier it
  // wrote is found here; detectSessionInUrl also parses an implicit fragment.
  return createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: true },
  })
}

function toLogin(router: ReturnType<typeof useRouter>, message: string) {
  router.replace('/login?error=' + encodeURIComponent(message))
}

function CallbackInner() {
  const router = useRouter()
  const params = useSearchParams()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const next = loginDestination(params.get('next') || params.get('redirect'))
      const providerError = params.get('error_description') || params.get('error')
      if (providerError) return toLogin(router, providerError)

      const supabase = getBrowserSupabase()
      if (!supabase) return toLogin(router, 'Supabase is not configured in this browser.')

      try {
        // PKCE / OAuth: exchange the ?code (the verifier is in this browser).
        const code = params.get('code')
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(window.location.href)
          if (error) throw error
        } else if (params.get('token_hash') && params.get('type')) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: params.get('token_hash')!,
            type: params.get('type') as 'magiclink' | 'email' | 'recovery' | 'invite' | 'signup',
          })
          if (error) throw error
        }
        // Implicit magic link: detectSessionInUrl already parsed the fragment.
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        const session = data.session
        if (!session) throw new Error('This sign-in link is invalid or has expired. Request a new one.')

        const res = await fetch('/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accessToken: session.access_token,
            refreshToken: session.refresh_token,
            maxAge: session.expires_in,
          }),
        })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error(body.error || 'Could not establish a secure server session.')
        }
        // Clear the token fragment from history before moving on.
        if (!cancelled) {
          window.history.replaceState(null, '', window.location.pathname)
          router.replace(next)
          router.refresh()
        }
      } catch (err) {
        if (!cancelled) toLogin(router, err instanceof Error ? err.message : 'Sign-in failed.')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="size-6 animate-spin text-primary" />
      <p className="text-sm">Finishing sign-in…</p>
    </div>
  )
}

export default function CallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center"><Loader2 className="size-6 animate-spin text-primary" /></div>}>
      <CallbackInner />
    </Suspense>
  )
}
