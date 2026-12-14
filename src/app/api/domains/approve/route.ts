import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase, insertAuditLog } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/**
 * POST /api/domains/approve { domain }
 * The one manual gate per new sending domain: lets an aging domain start its
 * cold ramp once its aging period is over (the nightly warmup job does the
 * actual switch). Only domains whose onboarding checklist finished (state
 * 'aging') can be approved.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse
  if (!supabase) return NextResponse.json({ ok: false, error: 'Supabase is not configured' }, { status: 503 })

  const body = await req.json().catch(() => ({}))
  const domain = String(body?.domain || '').trim().toLowerCase()
  if (!DOMAIN_RE.test(domain)) {
    return NextResponse.json({ ok: false, error: 'Invalid domain name' }, { status: 400 })
  }

  const actor = auth.user?.email || 'dashboard_user'
  const { data, error } = await supabase
    .from('sending_domains')
    .update({ approved_at: new Date().toISOString(), approved_by: actor, updated_at: new Date().toISOString() })
    .eq('domain', domain)
    .eq('state', 'aging')
    .is('approved_at', null)
    .select('domain, state, aging_started_at, aging_days, approved_at')
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!data || data.length === 0) {
    return NextResponse.json(
      { ok: false, error: `${domain} can't be approved: it isn't aging with a finished checklist, or it's already approved.` },
      { status: 409 }
    )
  }

  await insertAuditLog({ action: 'sending_domain_approve', actor, detail: { domain } }).catch(() => {})
  return NextResponse.json({ ok: true, domain: data[0] })
}
