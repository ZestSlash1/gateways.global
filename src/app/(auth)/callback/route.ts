import { NextRequest, NextResponse } from 'next/server'
import { createClient, type EmailOtpType } from '@supabase/supabase-js'
import { setAuthCookies } from '@/lib/server/auth'

/**
 * Route handler for Supabase OAuth and Magic Link authentication callbacks.
 * Exchanges authorization code or verifies token_hash for an authenticated session.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const tokenHash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type') as EmailOtpType | null
  const next = requestUrl.searchParams.get('next') || requestUrl.searchParams.get('redirect') || '/'

  // Clean next URL to prevent open redirect vulnerabilities
  const targetPath = next.startsWith('/') && !next.startsWith('//') ? next : '/'

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim()
  const supabaseKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY
  )?.trim()

  if (!supabaseUrl || !supabaseKey) {
    const errorUrl = new URL('/login', request.url)
    errorUrl.searchParams.set('error', 'Supabase credentials are not configured on the server.')
    return NextResponse.redirect(errorUrl)
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  // 1. Exchange PKCE authorization code for session
  if (code) {
    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code)

      if (error || !data.session) {
        const errorUrl = new URL('/login', request.url)
        errorUrl.searchParams.set('error', error?.message || 'Failed to exchange authorization code.')
        return NextResponse.redirect(errorUrl)
      }

      const redirectResponse = NextResponse.redirect(new URL(targetPath, request.url))
      setAuthCookies(redirectResponse, {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        maxAge: data.session.expires_in,
      })
      return redirectResponse
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown auth code exchange error'
      const errorUrl = new URL('/login', request.url)
      errorUrl.searchParams.set('error', message)
      return NextResponse.redirect(errorUrl)
    }
  }

  // 2. Verify OTP / Magic Link token hash
  if (tokenHash && type) {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type,
      })

      if (error || !data.session) {
        const errorUrl = new URL('/login', request.url)
        errorUrl.searchParams.set('error', error?.message || 'Invalid or expired magic link.')
        return NextResponse.redirect(errorUrl)
      }

      const redirectResponse = NextResponse.redirect(new URL(targetPath, request.url))
      setAuthCookies(redirectResponse, {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        maxAge: data.session.expires_in,
      })
      return redirectResponse
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Magic link verification failed'
      const errorUrl = new URL('/login', request.url)
      errorUrl.searchParams.set('error', message)
      return NextResponse.redirect(errorUrl)
    }
  }

  // No valid credentials provided in query params
  const fallbackUrl = new URL('/login', request.url)
  fallbackUrl.searchParams.set('error', 'Missing authorization code or token hash.')
  return NextResponse.redirect(fallbackUrl)
}
