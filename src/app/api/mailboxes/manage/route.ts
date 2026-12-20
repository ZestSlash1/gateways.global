import { inChunks } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase, insertAuditLog, deleteMailboxRows } from '@/lib/supabase'
import { verifyMailer } from '@/lib/server/mailer'
import { deleteMailcowMailbox } from '@/lib/server/mailcow'
import { WARMUP_FLOOR_CAP, WARMUP_TARGET_CAP } from '@/lib/warmup-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Helper to execute mailbox deletion from database, mailcow, and audit log.
 */
async function executeDeleteMailboxes(targetEmails: string[], actor: string) {
  const { count, error } = await deleteMailboxRows(targetEmails)
  if (error) {
    return { ok: false, status: 500, error: error.message || String(error) }
  }

  // Best-effort cleanup on Mailcow server
  for (const email of targetEmails) {
    try {
      await deleteMailcowMailbox(email)
    } catch (err) {
      console.warn(`[mailboxes/manage] Mailcow deletion failed for ${email}:`, err)
    }
  }

  await insertAuditLog({
    action: 'mailbox_delete',
    actor,
    detail: { mailboxes: targetEmails, count: targetEmails.length },
  }).catch(() => {})

  return {
    ok: true,
    status: 200,
    deletedCount: count,
    emails: targetEmails,
    message: `Successfully deleted ${targetEmails.length} mailbox(es) from database.`,
  }
}

/** Lower-cased addresses from body.emails, or body.email when no list is given. */
function targetEmailsOf(body: { emails?: unknown; email?: unknown }): string[] {
  if (Array.isArray(body?.emails)) {
    return body.emails
      .map((e: unknown) => String(e || '').trim().toLowerCase())
      .filter((e: string) => e.includes('@'))
  }
  const single = String(body?.email || '').trim().toLowerCase()
  return single.includes('@') ? [single] : []
}

/**
 * The status a mailbox gets back when it is unarchived. It was paused while
 * archived, and its warmup row may be weeks old.
 */
function unarchivedStatus(): 'paused' | 'warming' | 'active' {
  // Stays paused: Resume then re-checks the warmup row before it sends again.
  return 'paused'
}

/**
 * POST /api/mailboxes/manage { email, action, dailyCap?, emails? }
 *   delete          -- deletes mailbox(es) from database, warmup schedule, and mail server
 *   archive         -- pauses mailbox(es) and hides them from the dashboard (kept in DB + mailcow)
 *   unarchive       -- shows them again (status from unarchivedStatus())
 *   pause | resume  -- persists mailboxes.status (the sender skips paused mailboxes)
 *   test            -- real SMTP login with the mailbox's own credentials
 *   set_cap         -- today's warmup cap (mailbox_warmup.daily_cap), bounded by the ramp's floor and target
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  const action = String(body?.action || '').trim().toLowerCase()
  const actor = auth.user?.email || 'dashboard_user'

  if (action === 'delete') {
    const targetEmails = targetEmailsOf(body)
    if (targetEmails.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one valid email address is required' }, { status: 400 })
    }

    const res = await executeDeleteMailboxes(targetEmails, actor)
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: res.status })
    }
    return NextResponse.json(res)
  }

  if (!supabase) return NextResponse.json({ ok: false, error: 'Database is not configured' }, { status: 503 })

  if (action === 'archive' || action === 'unarchive') {
    const targetEmails = targetEmailsOf(body)
    if (targetEmails.length === 0) {
      return NextResponse.json({ ok: false, error: 'At least one valid email address is required' }, { status: 400 })
    }
    const archiving = action === 'archive'
    const change = archiving
      ? { status: 'paused' as const, archived_at: new Date().toISOString() }
      : { status: unarchivedStatus(), archived_at: null }
    const changed: string[] = []
    for (const batch of inChunks(targetEmails)) {
      const { data, error, count } = await supabase.from('mailboxes')
        .update(change, { count: 'exact' }).in('email', batch).select('email')
      if (error || count !== data?.length) {
        return NextResponse.json({ ok: false, error: error?.message ?? 'Unexpected mailbox update count', changed }, { status: 500 })
      }
      changed.push(...data.map(row => row.email))
    }
    await insertAuditLog({
      action: `mailbox_${action}`,
      actor,
      detail: { mailboxes: changed, count: changed.length, status: change.status },
    }).catch(() => {})
    return NextResponse.json({ ok: true, count: changed.length, emails: changed, status: change.status })
  }

  const email = String(body?.email || '').trim().toLowerCase()
  if (!email.includes('@')) return NextResponse.json({ ok: false, error: 'email is required' }, { status: 400 })

  const { data: mailbox, error: lookupError } = await supabase
    .from('mailboxes')
    .select('id, email, status, archived_at')
    .eq('email', email)
    .maybeSingle()
  if (lookupError) return NextResponse.json({ ok: false, error: lookupError.message }, { status: 500 })
  if (!mailbox) return NextResponse.json({ ok: false, error: `${email} is not a registered mailbox` }, { status: 404 })

  if (action === 'resume' && mailbox.archived_at) {
    return NextResponse.json(
      { ok: false, error: `${email} is archived. Unarchive it before resuming.` },
      { status: 409 }
    )
  }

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

/**
 * DELETE /api/mailboxes/manage { emails?: string[], email?: string } or ?email=...
 */
export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  let targetEmails = targetEmailsOf(body)

  if (targetEmails.length === 0) {
    const { searchParams } = new URL(req.url)
    const queryEmail = searchParams.get('email')
    if (queryEmail && queryEmail.includes('@')) {
      targetEmails = [queryEmail.trim().toLowerCase()]
    }
  }

  if (targetEmails.length === 0) {
    return NextResponse.json({ ok: false, error: 'At least one valid email address is required' }, { status: 400 })
  }

  const actor = auth.user?.email || 'dashboard_user'
  const res = await executeDeleteMailboxes(targetEmails, actor)
  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status })
  }
  return NextResponse.json(res)
}
