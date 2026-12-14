import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { linkHostBaseDomain } from '@/lib/link-hosts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/link-hosts/allowed?domain=links.example.com
 *
 * Caddy's on-demand TLS "ask" endpoint: a certificate is only issued for a
 * host this returns 2xx for -- links.<domain> where <domain> is a registered,
 * not retired, sending domain. Anything else gets 404, so nobody can make the
 * server request certificates for arbitrary names. The n8n onboarding runner
 * also calls it through https://links.<domain>/ to prove the host works end
 * to end (DNS, certificate, proxy).
 */
export async function GET(req: NextRequest) {
  const base = linkHostBaseDomain(new URL(req.url).searchParams.get('domain') || '')
  if (!base || !supabase) return new NextResponse(null, { status: 404 })

  const { data, error } = await supabase.from('sending_domains').select('state').eq('domain', base).maybeSingle()
  if (error) {
    console.error('[link-hosts] registry lookup failed:', error.message)
    return new NextResponse(null, { status: 503 })
  }
  if (!data || data.state === 'burned') return new NextResponse(null, { status: 404 })
  return NextResponse.json({ ok: true, domain: base })
}
