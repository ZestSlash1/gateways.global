import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { inspectSendingDomains, listSendingDomainNames } from '@/lib/server/sending-domains'
import { addMailcowSendingDomain } from '@/lib/server/mailcow'
import { insertAuditLog } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/**
 * GET  /api/domains              every sending domain with live DNS checks
 * GET  /api/domains?domain=x     one domain
 * GET  /api/domains?view=names   names + sending state only (no DNS lookups)
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const params = new URL(req.url).searchParams
  try {
    if (params.get('view') === 'names') {
      return NextResponse.json({ ok: true, domains: await listSendingDomainNames() })
    }
    const only = params.get('domain')?.trim().toLowerCase() || undefined
    if (only && !DOMAIN_RE.test(only)) {
      return NextResponse.json({ ok: false, error: 'Invalid domain name' }, { status: 400 })
    }
    return NextResponse.json({ ok: true, ...(await inspectSendingDomains(only)) })
  } catch (err) {
    console.error('[domains] Inspection failed:', err)
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}

/**
 * POST /api/domains { domain }
 * Adds a sending domain on the mail server (domain + 2048-bit DKIM key +
 * postmaster/abuse aliases) and returns the DNS records to publish.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  const domain = String(body?.domain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
  if (!DOMAIN_RE.test(domain)) {
    return NextResponse.json({ ok: false, error: 'Enter a domain name like example.com' }, { status: 400 })
  }

  const added = await addMailcowSendingDomain(domain)
  if (!added.success) {
    return NextResponse.json({ ok: false, error: added.error || 'The mail server rejected the domain' }, { status: 502 })
  }

  await insertAuditLog({ action: 'sending_domain_add', actor: auth.user?.email || 'dashboard_user', detail: { domain } }).catch(() => {})

  try {
    const overview = await inspectSendingDomains(domain)
    return NextResponse.json({ ok: true, ...overview })
  } catch (err) {
    return NextResponse.json({ ok: true, domains: [], warning: err instanceof Error ? err.message : String(err) })
  }
}
