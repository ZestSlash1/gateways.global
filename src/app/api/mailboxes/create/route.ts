import { NextResponse } from 'next/server'
import { WARMUP_START_CAP, WARMUP_TARGET_CAP } from '@/lib/warmup-guard'
import crypto from 'crypto'
import { supabase } from '@/lib/supabase'
import { createMailcowMailbox } from '@/lib/server/mailcow'
import { requireRole } from '@/lib/server/auth'

function generateStrongPassword(length = 24): string {
  // Generates a cryptographically strong password meeting all complexity checks
  const randomChars = crypto.randomBytes(length).toString('base64url').slice(0, length - 4)
  return `${randomChars}!A1#`
}

export async function POST(req: Request) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json()
    const rawPrefix = String(body.prefix || '').trim().toLowerCase()
    const displayName = String(body.displayName || '').trim() || rawPrefix
    const domain = String(body.domain || 'gateways.global').trim().toLowerCase()

    // Validate prefix
    if (!rawPrefix) {
      return NextResponse.json({ error: 'Mailbox name / prefix is required' }, { status: 400 })
    }

    // Strip leading/trailing dots or @
    const cleanPrefix = rawPrefix.replace(/^@+/, '').replace(/@.*$/, '').trim()
    const prefixRegex = /^[a-z0-9][a-z0-9._-]*[a-z0-9]$|^[a-z0-9]$/
    if (!prefixRegex.test(cleanPrefix)) {
      return NextResponse.json(
        { error: 'Invalid mailbox name. Use alphanumeric characters, dots, hyphens, or underscores.' },
        { status: 400 }
      )
    }

    const email = `${cleanPrefix}@${domain}`

    // 1. Check if mailbox already exists in Supabase
    if (supabase) {
      const { data: existing } = await supabase
        .from('mailboxes')
        .select('id')
        .eq('email', email)
        .maybeSingle()

      if (existing) {
        return NextResponse.json(
          { error: `Mailbox ${email} already exists in Conduit fleet.` },
          { status: 409 }
        )
      }
    }

    // 2. Generate secure credentials
    const password = generateStrongPassword(24)

    // 3. Auto-provision in Mailcow with 10 GB pooled quota
    const mailcowRes = await createMailcowMailbox({
      domain,
      localPart: cleanPrefix,
      name: displayName,
      password,
      quotaMb: 10240, // 10 GB pooled quota
    })

    if (!mailcowRes.success) {
      return NextResponse.json(
        { error: mailcowRes.error || 'Failed to provision mailbox on mail server.' },
        { status: 502 }
      )
    }

    // 4. Auto-register in Supabase mailboxes fleet
    let createdMailbox = {
      id: crypto.randomUUID(),
      domain,
      email,
      provider: 'Custom SMTP',
      warmup_stage: 'Day 1',
      daily_limit: WARMUP_START_CAP,
      sent_today: 0,
      health_score: 100,
      status: 'warming' as const,
    }

    if (supabase) {
      const { data, error: insertError } = await supabase
        .from('mailboxes')
        .insert({
          domain,
          email,
          provider: 'Custom SMTP',
          warmup_stage: 'Day 1',
          daily_limit: WARMUP_START_CAP,
          sent_today: 0,
          health_score: 100,
          status: 'warming',
          smtp_password: password,
        })
        .select('*')
        .single()

      if (insertError) {
        console.error('[mailboxes/create] Failed to insert into mailboxes table:', insertError)
        return NextResponse.json(
          { error: `Mailbox created on mail server but failed to register in database: ${insertError.message}` },
          { status: 500 }
        )
      }

      if (data) {
        createdMailbox = {
          id: data.id,
          domain: data.domain,
          email: data.email,
          provider: data.provider,
          warmup_stage: data.warmup_stage,
          daily_limit: data.daily_limit,
          sent_today: data.sent_today,
          health_score: data.health_score,
          status: data.status,
        }
      }

      // 5. Auto-seed into mailbox_warmup with safe start
      const { error: warmupError } = await supabase.from('mailbox_warmup').insert({
        mailbox: email,
        started_at: new Date().toISOString(),
        ramp_day: 1,
        daily_cap: WARMUP_START_CAP,
        target_cap: WARMUP_TARGET_CAP,
        sent_today: 0,
        bounces_today: 0,
        complaints_today: 0,
        sent_yesterday: 0,
        bounces_yesterday: 0,
        complaints_yesterday: 0,
        consecutive_clean_days: 0,
      })

      if (warmupError) {
        console.warn('[mailboxes/create] Non-fatal: Failed to seed mailbox_warmup row:', warmupError)
      }

      // 6. Record audit log entry
      try {
        await supabase.from('audit_log').insert({
          action: 'mailbox_create',
          actor: 'dashboard_user',
          detail: {
            mailbox: email,
            domain,
            provider: 'Custom SMTP',
            quota_mb: 10240,
            warmup_day: 1,
            initial_cap: WARMUP_START_CAP,
            target_cap: WARMUP_TARGET_CAP,
            spf_dkim_inherited: true,
          },
        })
      } catch (auditErr) {
        console.warn('[mailboxes/create] Non-fatal: Failed to write audit_log:', auditErr)
      }
    }

    return NextResponse.json({
      ok: true,
      mailbox: createdMailbox,
      quotaMb: 10240,
      message: `Mailbox ${email} provisioned and registered with 10 GB pooled quota.`,
    })
  } catch (err) {
    console.error('[mailboxes/create] Unexpected error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
