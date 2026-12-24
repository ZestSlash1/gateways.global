import { allRows } from '@/lib/postgrest'
import 'server-only'

import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'
import { getSeedCredential } from '@/lib/server/secrets'

export interface SeedAccountResponse {
  id: string
  provider: string
  email: string
  imapHost: string
  imapPort: number
  active: boolean
  hasPassword: boolean
  createdAt: string
}

function resolveProviderDefaults(email: string, explicitProvider?: string, explicitHost?: string, explicitPort?: number) {
  const normEmail = email.toLowerCase().trim()
  const domain = normEmail.split('@')[1] || ''

  let provider = explicitProvider?.trim() || ''
  let host = explicitHost?.trim() || ''
  const port = explicitPort || 993

  if (!provider || provider.toLowerCase() === 'auto') {
    if (domain.includes('gmail') || domain.includes('googlemail')) {
      provider = 'Gmail'
    } else if (
      domain.includes('outlook') ||
      domain.includes('hotmail') ||
      domain.includes('live.com') ||
      domain.includes('msn.com')
    ) {
      provider = 'Outlook'
    } else if (domain.includes('yahoo') || domain.includes('ymail') || domain.includes('aol')) {
      provider = 'Yahoo'
    } else if (domain.includes('icloud') || domain.includes('me.com') || domain.includes('mac.com')) {
      provider = 'iCloud'
    } else {
      provider = 'Custom'
    }
  }

  if (!host) {
    switch (provider.toLowerCase()) {
      case 'gmail':
        host = 'imap.gmail.com'
        break
      case 'outlook':
      case 'hotmail':
        host = 'outlook.office365.com'
        break
      case 'yahoo':
        host = 'imap.mail.yahoo.com'
        break
      case 'icloud':
        host = 'imap.mail.me.com'
        break
      default:
        host = `imap.${domain}`
    }
  }

  return { provider, host, port }
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database connection unavailable' }, { status: 503 })
  }

  try {
    const { data, error } = await allRows(supabase
      .from('seed_accounts')
      .select('id, provider, email, imap_host, imap_port, credential_ref, active, created_at, app_password')
      .order('created_at', { ascending: false }))

    if (error) {
      console.error('[seeds/GET] Failed to query seed_accounts:', error)
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    const seeds: SeedAccountResponse[] = (data || []).map((row) => ({
      id: row.id,
      provider: row.provider,
      email: row.email,
      imapHost: row.imap_host,
      imapPort: row.imap_port,
      active: Boolean(row.active),
      hasPassword: Boolean(row.app_password?.trim() || getSeedCredential(row.credential_ref)),
      createdAt: row.created_at,
    }))

    return NextResponse.json({ ok: true, seeds })
  } catch (err) {
    console.error('[seeds/GET] Unexpected error:', err)
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json().catch(() => ({}))
    const rawEmail = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || body.appPassword || '').trim()

    if (!rawEmail) {
      return NextResponse.json({ ok: false, error: 'email is required' }, { status: 400 })
    }

    // Basic email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(rawEmail)) {
      return NextResponse.json({ ok: false, error: 'Valid email address is required (e.g. name@gmail.com)' }, { status: 400 })
    }

    if (!supabase) {
      return NextResponse.json({ ok: false, error: 'Database connection unavailable' }, { status: 503 })
    }

    const { provider, host, port } = resolveProviderDefaults(
      rawEmail,
      body.provider,
      body.imapHost || body.imap_host,
      body.imapPort || body.imap_port
    )

    const payload: Record<string, unknown> = {
      email: rawEmail,
      provider,
      imap_host: host,
      imap_port: port,
      credential_ref: 'db',
      active: body.active !== false,
    }

    if (password) {
      payload.app_password = password
    }
    if (body.authType || body.auth_type) {
      payload.auth_type = body.authType || body.auth_type
    }
    if (body.oauthToken || body.oauth_token) {
      payload.oauth_token = body.oauthToken || body.oauth_token
    }

    const { data, error } = await supabase
      .from('seed_accounts')
      .upsert(payload, { onConflict: 'email' })
      .select('id, provider, email, imap_host, imap_port, active, created_at, app_password, credential_ref')
      .single()

    if (error) {
      console.error('[seeds/POST] Failed to save seed account:', error)
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    // Write audit log entry
    try {
      await supabase.from('audit_log').insert({
        action: 'seed_account_upsert',
        actor: 'operator',
        detail: {
          id: data.id,
          email: data.email,
          provider: data.provider,
          imap_host: data.imap_host,
        },
      })
    } catch (auditErr) {
      console.warn('[seeds/POST] Non-fatal: Failed to write audit log:', auditErr)
    }

    const created: SeedAccountResponse = {
      id: data.id,
      provider: data.provider,
      email: data.email,
      imapHost: data.imap_host,
      imapPort: data.imap_port,
      active: Boolean(data.active),
      hasPassword: Boolean(data.app_password?.trim() || getSeedCredential(data.credential_ref)),
      createdAt: data.created_at,
    }

    return NextResponse.json({ ok: true, seed: created })
  } catch (err) {
    console.error('[seeds/POST] Unexpected error:', err)
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database connection unavailable' }, { status: 503 })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '').trim()

    if (!id) {
      return NextResponse.json({ ok: false, error: 'Seed account id is required' }, { status: 400 })
    }

    const updates: Record<string, unknown> = {}
    if (typeof body.active === 'boolean') {
      updates.active = body.active
    }
    if (body.password) {
      updates.app_password = String(body.password).trim()
    }
    if (body.imapHost) {
      updates.imap_host = String(body.imapHost).trim()
    }
    if (body.imapPort) {
      updates.imap_port = Number(body.imapPort)
    }

    const { error } = await supabase.from('seed_accounts').update(updates).eq('id', id)
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database connection unavailable' }, { status: 503 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')?.trim()

    if (!id) {
      return NextResponse.json({ ok: false, error: 'Missing seed id parameter' }, { status: 400 })
    }

    const { error } = await supabase.from('seed_accounts').delete().eq('id', id)
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Internal server error' }, { status: 500 })
  }
}
