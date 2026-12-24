import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { registerDevice, unregisterDevice } from '../device-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RegisterDeviceBody {
  pushToken?: string
  platform?: 'ios' | 'android'
  deviceName?: string
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  let body: RegisterDeviceBody | null = null
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body in request' },
      { status: 400 }
    )
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, error: 'Request body must be a valid JSON object' },
      { status: 400 }
    )
  }

  const { pushToken, platform, deviceName } = body

  if (!pushToken || typeof pushToken !== 'string' || !pushToken.trim()) {
    return NextResponse.json(
      { ok: false, error: 'Missing or invalid required field: pushToken' },
      { status: 400 }
    )
  }

  if (platform !== 'ios' && platform !== 'android') {
    return NextResponse.json(
      { ok: false, error: 'Invalid platform: must be "ios" or "android"' },
      { status: 400 }
    )
  }

  const device = await registerDevice({
    userId: auth.user.id,
    pushToken,
    platform,
    deviceName,
  })

  return NextResponse.json({ ok: true, device }, { status: 200 })
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  const url = new URL(req.url)
  let pushToken = url.searchParams.get('pushToken')?.trim()

  if (!pushToken) {
    try {
      const body = await req.json()
      if (body && typeof body.pushToken === 'string') {
        pushToken = body.pushToken.trim()
      }
    } catch {
      // Body is optional if deleting all or token is in query param
    }
  }

  const result = await unregisterDevice({
    userId: auth.user.id,
    pushToken,
  })

  return NextResponse.json({ ok: true, unregistered: result.unregistered }, { status: 200 })
}
