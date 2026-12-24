import { NextRequest } from 'next/server'
import { extractCookieTokenFromRequest, requireRole } from '@/lib/server/auth'
import { getSupabaseConfig } from '@/lib/server/secrets'

// PostgREST still enforces per-table grants, column privileges and RLS as
// the caller. Do not use a service client to forward browser-supplied filters.
const tables = new Set(['send_stats', 'mailboxes', 'mailbox_warmup', 'campaigns', 'leads', 'email_replies',
  'audit_log', 'domain_settings', 'message_templates', 'suppression_list', 'automation_runs', 'sending_domains'])

async function data(request: NextRequest, context: { params: Promise<{ table: string }> }) {
  const { table } = await context.params
  if (!tables.has(table)) return Response.json({ message: 'Unknown resource' }, { status: 404 })
  const token = extractCookieTokenFromRequest(request)
  if (!token || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ message: 'Session required' }, { status: 401 })
  }
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  const { url, anonKey } = getSupabaseConfig()
  if (!anonKey) return Response.json({ message: 'Data service unavailable' }, { status: 503 })
  const headers = new Headers({ apikey: anonKey, authorization: 'Bearer ' + token })
  for (const key of ['content-type', 'accept', 'prefer', 'range', 'range-unit']) {
    const value = request.headers.get(key)
    if (value) headers.set(key, value)
  }
  const upstream = await fetch(new URL('/rest/v1/' + table + request.nextUrl.search, url), {
    headers, method: request.method, body: request.body ? await request.arrayBuffer() : undefined,
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30000),
  })
  const out = new Headers({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
  for (const key of ['content-type', 'content-range', 'preference-applied']) {
    const value = upstream.headers.get(key)
    if (value) out.set(key, value)
  }
  return new Response(upstream.body, { status: upstream.status, headers: out })
}

export { data as GET, data as HEAD, data as POST, data as PATCH, data as DELETE }
