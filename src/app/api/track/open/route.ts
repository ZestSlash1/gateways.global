import { NextRequest, NextResponse } from 'next/server'
import { recordOpenTracking } from '@/lib/supabase'

// 1x1 transparent GIF base64
const TRANSPARENT_GIF_BUFFER = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
)

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const campaignId = searchParams.get('c') || searchParams.get('campaignId') || undefined
  const recipientEmail = searchParams.get('r') || searchParams.get('email') || undefined

  if (campaignId || recipientEmail) {
    try {
      await recordOpenTracking(campaignId, recipientEmail)
    } catch (err) {
      console.error('[track/open] Failed to record open event:', err)
    }
  }

  return new NextResponse(TRANSPARENT_GIF_BUFFER, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Content-Length': TRANSPARENT_GIF_BUFFER.length.toString(),
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
    },
  })
}
