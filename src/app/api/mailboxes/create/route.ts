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

export interface CreatedMailboxItem {
  id: string
  domain: string
  email: string
  provider: string
  warmup_stage: string
  daily_limit: number
  sent_today: number
  health_score: number
  status: 'warming' | 'active' | 'paused'
}

export interface SkippedMailboxItem {
  domain: string
  email: string
  reason: string
}

export interface FailedMailboxItem {
  domain: string
  email: string
  error: string
}

export async function POST(req: Request) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json()
    const rawPrefix = String(body.prefix || '').trim().toLowerCase()
    const displayName = String(body.displayName || '').trim() || rawPrefix

    // Extract target domains: support both `domains: string[]` and `domain: string`
    let targetDomains: string[] = []
    if (Array.isArray(body.domains)) {
      targetDomains = body.domains
        .map((d: unknown) => String(d || '').trim().toLowerCase())
        .filter(Boolean)
      if (targetDomains.length === 0) {
        return NextResponse.json({ error: 'At least one sending domain must be selected.' }, { status: 400 })
      }
    } else if (body.domain) {
      targetDomains = [String(body.domain).trim().toLowerCase()]
    } else {
      targetDomains = ['gateways.global']
    }

    // Deduplicate
    targetDomains = Array.from(new Set(targetDomains))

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

    const createdMailboxes: CreatedMailboxItem[] = []
    const skippedMailboxes: SkippedMailboxItem[] = []
    const failedMailboxes: FailedMailboxItem[] = []

    for (const domain of targetDomains) {
      const email = `${cleanPrefix}@${domain}`

      // 1. Check if mailbox already exists in Supabase
      if (supabase) {
        try {
          const { data: existing } = await supabase
            .from('mailboxes')
            .select('id')
            .eq('email', email)
            .maybeSingle()

          if (existing) {
            skippedMailboxes.push({
              domain,
              email,
              reason: `Mailbox ${email} already exists in Conduit fleet.`,
            })
            continue
          }
        } catch (dbCheckErr) {
          console.warn(`[mailboxes/create] DB check failed for ${email}:`, dbCheckErr)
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
        failedMailboxes.push({
          domain,
          email,
          error: mailcowRes.error || 'Failed to provision mailbox on mail server.',
        })
        continue
      }

      // 4. Auto-register in Supabase mailboxes fleet
      let createdMailbox: CreatedMailboxItem = {
        id: crypto.randomUUID(),
        domain,
        email,
        provider: 'Custom SMTP',
        warmup_stage: 'Day 1',
        daily_limit: WARMUP_START_CAP,
        sent_today: 0,
        health_score: 100,
        status: 'warming',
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
          console.error(`[mailboxes/create] Failed to insert ${email} into mailboxes table:`, insertError)
          failedMailboxes.push({
            domain,
            email,
            error: `Mailbox created on mail server but failed to register in database: ${insertError.message}`,
          })
          continue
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
          console.warn(`[mailboxes/create] Non-fatal: Failed to seed mailbox_warmup for ${email}:`, warmupError)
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
          console.warn(`[mailboxes/create] Non-fatal: Failed to write audit_log for ${email}:`, auditErr)
        }
      }

      createdMailboxes.push(createdMailbox)
    }

    // Handle single domain legacy responses for backward compatibility
    if (targetDomains.length === 1) {
      if (skippedMailboxes.length > 0) {
        return NextResponse.json({ error: skippedMailboxes[0].reason }, { status: 409 })
      }
      if (failedMailboxes.length > 0) {
        return NextResponse.json({ error: failedMailboxes[0].error }, { status: 502 })
      }
      return NextResponse.json({
        ok: true,
        createdCount: 1,
        mailbox: createdMailboxes[0],
        mailboxes: createdMailboxes,
        quotaMb: 10240,
        message: `Mailbox ${createdMailboxes[0].email} provisioned and registered with 10 GB pooled quota.`,
      })
    }

    // Multi-domain aggregate response
    const hasSuccess = createdMailboxes.length > 0
    if (!hasSuccess && failedMailboxes.length > 0 && skippedMailboxes.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: failedMailboxes.map((f) => `${f.domain}: ${f.error}`).join('; '),
          failed: failedMailboxes,
          skipped: skippedMailboxes,
        },
        { status: 502 }
      )
    }

    if (!hasSuccess && skippedMailboxes.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: skippedMailboxes.map((s) => s.reason).join('; '),
          failed: failedMailboxes,
          skipped: skippedMailboxes,
        },
        { status: 409 }
      )
    }

    return NextResponse.json({
      ok: true,
      createdCount: createdMailboxes.length,
      mailboxes: createdMailboxes,
      mailbox: createdMailboxes[0] || null,
      skipped: skippedMailboxes,
      failed: failedMailboxes,
      quotaMb: 10240,
      message: `Successfully provisioned ${createdMailboxes.length} of ${targetDomains.length} requested mailboxes.`,
    })
  } catch (err) {
    console.error('[mailboxes/create] Unexpected error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    )
  }
}
