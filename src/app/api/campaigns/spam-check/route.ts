import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase, isValidUuid } from '@/lib/supabase'
import { scoreCampaignContent, SpamCheckUnavailableError } from '@/lib/server/spam-score'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Scores an email with rspamd before it is sent.
 * Body: { subject, bodyTemplate, fromMailbox, trackOpens? } for a draft, or
 *       { campaignId } to score an existing campaign as stored.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  let { subject, bodyTemplate, fromMailbox, trackOpens } = body as {
    subject?: string
    bodyTemplate?: string
    fromMailbox?: string
    trackOpens?: boolean
  }
  const campaignId: string | undefined = body.campaignId

  if (campaignId) {
    if (!supabase || !isValidUuid(campaignId)) return NextResponse.json({ ok: false, error: 'Unknown campaign' }, { status: 400 })
    const { data, error } = await supabase
      .from('campaigns')
      .select('subject, body_template, throttling')
      .eq('id', campaignId)
      .maybeSingle()
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ ok: false, error: 'Campaign not found' }, { status: 404 })
    subject = data.subject
    bodyTemplate = data.body_template
    fromMailbox = data.throttling?.selectedMailboxes?.[0]
    trackOpens = data.throttling?.trackOpens
  }

  if (!subject || !bodyTemplate || !fromMailbox) {
    return NextResponse.json({ ok: false, error: 'subject, bodyTemplate and fromMailbox are required' }, { status: 400 })
  }

  try {
    const result = await scoreCampaignContent({ subject, bodyTemplate, fromMailbox, trackOpens, campaignId })
    return NextResponse.json({ ok: true, ...result })
  } catch (err) {
    const unavailable = err instanceof SpamCheckUnavailableError
    console.error('[spam-check]', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err), unavailable },
      { status: unavailable ? 503 : 500 }
    )
  }
}
