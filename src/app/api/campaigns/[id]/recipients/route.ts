import { NextRequest, NextResponse } from 'next/server'
import { supabase, isValidUuid } from '@/lib/supabase'
import { requireRole } from '@/lib/server/auth'

/**
 * One page of a campaign's blast_queue rows plus the real total (exact
 * count). `total` used to be the page length, a non-UUID id dropped the
 * campaign filter (returning other campaigns' rows), and errors came back as
 * an empty list.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params
  if (!isValidUuid(id)) {
    return NextResponse.json({ ok: false, error: 'Invalid campaign id' }, { status: 400 })
  }
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase is not configured' }, { status: 503 })
  }

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || undefined
  const search = searchParams.get('search')?.trim() || undefined
  const limit = Math.min(500, Math.max(1, Number(searchParams.get('limit')) || 100))
  const offset = Math.max(0, Number(searchParams.get('offset')) || 0)

  let query = supabase
    .from('blast_queue')
    .select('id, recipient_email, status, assigned_mailbox, sent_at, opened_at, clicked_at, error_message, created_at', {
      count: 'exact',
    })
    .eq('campaign_id', id)
    .order('created_at', { ascending: false })
    .order('id')
    .range(offset, offset + limit - 1)
  if (status && status !== 'all') query = query.eq('status', status)
  if (search) query = query.ilike('recipient_email', `%${search}%`)

  const { data, error, count } = await query
  if (error) {
    return NextResponse.json({ ok: false, error: `blast_queue read failed: ${error.message}` }, { status: 500 })
  }

  return NextResponse.json({ ok: true, recipients: data || [], total: count ?? 0, offset, limit })
}
