import { NextRequest, NextResponse } from 'next/server'
import {
  setAuthCookies,
  clearAuthCookies,
  getSessionUser,
  DEV_MOCK_USER,
  DEV_MOCK_TOKEN,
} from '@/lib/server/auth'

/**
 * Session management endpoint.
 * Synchronizes client Supabase authentication with server-side HttpOnly cookies.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request)
  return NextResponse.json({ user })
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))

    // Handle logout action
    if (body.action === 'logout') {
      const response = NextResponse.json({ ok: true, message: 'Logged out successfully' })
      clearAuthCookies(response)
      return response
    }

    // Handle development mode mock login
    if (body.action === 'dev_login') {
      if (process.env.NODE_ENV !== 'development') {
        return NextResponse.json(
          { error: 'Dev login only available in development environment' },
          { status: 403 }
        )
      }

      const response = NextResponse.json({
        ok: true,
        user: DEV_MOCK_USER,
        message: 'Dev mock admin session established',
      })
      setAuthCookies(response, {
        accessToken: DEV_MOCK_TOKEN,
        maxAge: 60 * 60 * 24 * 7,
      })
      return response
    }

    // Standard session cookie sync
    const { accessToken, refreshToken, maxAge } = body
    if (!accessToken || typeof accessToken !== 'string') {
      return NextResponse.json(
        { error: 'accessToken is required and must be a string' },
        { status: 400 }
      )
    }

    const response = NextResponse.json({ ok: true })
    setAuthCookies(response, {
      accessToken,
      refreshToken: typeof refreshToken === 'string' ? refreshToken : undefined,
      maxAge: typeof maxAge === 'number' ? maxAge : undefined,
    })

    return response
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Session sync failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, message: 'Cookies cleared' })
  clearAuthCookies(response)
  return response
}
