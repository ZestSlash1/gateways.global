import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase, insertAuditLog } from '@/lib/supabase'
import { verifyMailer } from '@/lib/server/mailer'
import { WARMUP_FLOOR_CAP, WARMUP_TARGET_CAP } from '@/lib/warmup-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/mailboxes/manage { email, action, dailyCap? }
 *   pause | resume  -- persists mailboxes.status (the sender skips paused mailboxes)
 *   test            -- real SMTP login with the mailbox's own credentials
 *   set_cap         -- today's warmup cap (mailbox_warmup.daily_cap), bounded by the ramp's floor and target
 *
 * These actions used to change only browser state (pause, cap) or report a
 * canned "TLS 1.3 handshake verified" after a timeout (test).
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  if (!supabase) return NextResponse.json({ ok: false, error: 'Database is not configured' }, { status: 503 })

  const body = await req.json().catch(() => ({}))
  const email = String(body?.email || '').trim().toLowerCase()
  const action = String(body?.action || '')
  if (!email.includes('@')) return NextResponse.json({ ok: false, error: 'email is required' }, { status: 400 })

  const { data: mailbox, error: lookupError } = await supabase
    .from('mailboxes')
    .select('id, email, status')
    .eq('email', email)
    .maybeSingle()
  if (lookupError) return NextResponse.json({ ok: false, error: lookupError.message }, { status: 500 })
  if (!mailbox) return NextResponse.json({ ok: false, error: `${email} is not a registered mailbox` }, { status: 404 })

  const actor = auth.user?.email || 'dashboard_user'

  if (action === 'pause' || action === 'resume') {
    let status: 'paused' | 'warming' | 'active' = 'paused'
    if (action === 'resume') {
      const { data: warmup } = await supabase
        .from('mailbox_warmup')
        .select('daily_cap, target_cap')
        .eq('mailbox', email)
        .maybeSingle()
      status = warmup && (warmup.daily_cap ?? 0) >= (warmup.target_cap ?? WARMUP_TARGET_CAP) ? 'active' : 'warming'
    }
    const { error } = await supabase.from('mailboxes').update({ status }).eq('email', email)
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    await insertAuditLog({ action: `mailbox_${action}`, actor, detail: { mailbox: email, status } }).catch(() => {})
    return NextResponse.json({ ok: true, email, status })
  }

  if (action === 'test') {
    const started = Date.now()
    try {
      await verifyMailer(email)
      return NextResponse.json({ ok: true, email, latencyMs: Date.now() - started, message: 'SMTP login succeeded' })
    } catch (err) {
      return NextResponse.json(
        { ok: false, email, error: err instanceof Error ? err.message : String(err) },
        { status: 502 }
      )
    }
  }

  if (action === 'set_cap') {
    const { data: warmup } = await supabase
      .from('mailbox_warmup')
      .select('daily_cap, target_cap')
      .eq('mailbox', email)
      .maybeSingle()
    if (!warmup) return NextResponse.json({ ok: false, error: `${email} has no warmup schedule` }, { status: 404 })
    const target = warmup.target_cap ?? WARMUP_TARGET_CAP
    const requested = Math.round(Number(body?.dailyCap))
    if (!Number.isFinite(requested)) return NextResponse.json({ ok: false, error: 'dailyCap must be a number' }, { status: 400 })
    const dailyCap = Math.max(WARMUP_FLOOR_CAP, Math.min(target, requested))
    const { error } = await supabase
      .from('mailbox_warmup')
      .update({ daily_cap: dailyCap, updated_at: new Date().toISOString() })
      .eq('mailbox', email)
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    await insertAuditLog({
      action: 'mailbox_cap_set',
      actor,
      detail: { mailbox: email, old_cap: warmup.daily_cap, new_cap: dailyCap },
    }).catch(() => {})
    return NextResponse.json({ ok: true, email, dailyCap, clamped: dailyCap !== requested })
  }

  return NextResponse.json({ ok: false, error: `Unknown action "${action}"` }, { status: 400 })
}
