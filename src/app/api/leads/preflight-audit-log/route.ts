import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'

interface PreflightAuditCounts {
  total: number
  valid: number
  invalidSyntax: number
  duplicates: number
  likelyTypoDomain: number
  noMailServer: number
  alreadySuppressed: number
}

/**
 * Records a summary of a completed leads-preflight audit run to the
 * project's existing audit_log table (spec: "Every preflight audit run is
 * recorded"). Non-fatal by design - a logging failure must never block the
 * import the user is actually trying to do, matching the existing pattern
 * in src/app/api/mailboxes/create/route.ts.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, 'viewer')
  if (auth.errorResponse) return auth.errorResponse
  const actor = auth.user.email

  const rawBody = await request.json().catch(() => ({}))
  const filename = typeof rawBody?.filename === 'string' ? rawBody.filename : 'unknown-file'
  const counts = rawBody?.counts as Partial<PreflightAuditCounts> | undefined

  if (!counts || typeof counts.total !== 'number') {
    return NextResponse.json({ error: 'Missing or invalid counts' }, { status: 400 })
  }

  if (!supabase) {
    return NextResponse.json({ ok: true, skipped: 'supabase_not_configured' })
  }

  try {
    const { error } = await supabase.from('audit_log').insert({
      action: 'leads_preflight_audit',
      actor,
      detail: {
        filename,
        total: counts.total,
        valid: counts.valid ?? 0,
        invalid_syntax: counts.invalidSyntax ?? 0,
        duplicates: counts.duplicates ?? 0,
        likely_typo_domain: counts.likelyTypoDomain ?? 0,
        no_mail_server: counts.noMailServer ?? 0,
        already_suppressed: counts.alreadySuppressed ?? 0,
      },
    })
    if (error) throw error
  } catch (err) {
    console.warn('[leads-preflight-audit-log] Non-fatal: Failed to write audit_log:', err)
    return NextResponse.json({ ok: true, warning: 'audit_log write failed' })
  }

  return NextResponse.json({ ok: true })
}
