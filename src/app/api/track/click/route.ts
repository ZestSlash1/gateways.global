import { NextRequest, NextResponse } from 'next/server'
import { recordClickTracking } from '@/lib/supabase'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const campaignId = searchParams.get('c') || searchParams.get('campaignId') || undefined
  const recipientEmail = searchParams.get('r') || searchParams.get('email') || undefined
  const targetUrl = searchParams.get('u') || searchParams.get('url') || 'https://gateways.global'

  if (campaignId || recipientEmail) {
    try {
      await recordClickTracking(campaignId, recipientEmail)
    } catch (err) {
      console.error('[track/click] Failed to record click event:', err)
    }
  }

  // Validate redirect target to prevent open redirect vulnerabilities
  let safeDestination = 'https://gateways.global'
  try {
    const parsed = new URL(targetUrl)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      safeDestination = parsed.href
    }
  } catch {
    safeDestination = 'https://gateways.global'
  }

  return NextResponse.redirect(safeDestination, { status: 302 })
}
