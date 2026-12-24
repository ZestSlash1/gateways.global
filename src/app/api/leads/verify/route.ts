import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { getMailboxVerifier } from '@/lib/server/mailbox-verifier'
import { supabaseVerificationStore } from '@/lib/server/mailbox-verification-store'
import { pollVerificationJob, startListVerification } from '@/lib/server/mailbox-verification-service'

// Two bulk tasks' worth; the Validator sends whole files in one request.
const MAX_EMAILS_PER_REQUEST = 100_000

/**
 * Mailbox verification (does this inbox exist?) for lead lists.
 *
 *   GET  /api/leads/verify            -> { configured, provider, status }
 *   POST /api/leads/verify {emails}   -> cached verdicts + jobs for the rest
 *   GET  /api/leads/verify?job=<id>   -> job progress; caches results when done
 *
 * Checks are probes against other companies' mail servers from the
 * checker's IP, so starting them needs the operator role.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const name = request.nextUrl.searchParams.get('provider') || 'smtp-checker'
  const provider = getMailboxVerifier(name)
  const jobId = request.nextUrl.searchParams.get('job')

  try {
    if (jobId) {
      const job = await pollVerificationJob(jobId, { store: supabaseVerificationStore, provider })
      if (!job) return NextResponse.json({ error: 'Verification job not found' }, { status: 404 })
      return NextResponse.json({ job })
    }

    let status: { online: boolean; detail: string } | null = null
    let statusError: string | null = null
    if (provider) {
      try {
        status = await provider.getStatus()
      } catch (err) {
        statusError = err instanceof Error ? err.message : String(err)
      }
    }
    return NextResponse.json({
      configured: Boolean(provider),
      paidConfigured: Boolean(getMailboxVerifier('zerobounce')),
      provider: provider?.name ?? null,
      status,
      statusError,
    })
  } catch (err) {
    console.error('[leads-verify] GET failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Verification status check failed' },
      { status: 502 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await request.json().catch(() => ({}))
  const name = body?.provider ?? 'smtp-checker'
  if (!['smtp-checker', 'zerobounce', 'hygiene'].includes(name)) return NextResponse.json({ error: 'Unknown provider' }, { status: 400 })
  if (name === 'zerobounce' && body?.lookupOnly !== true && (body?.confirmPaid !== true || !getMailboxVerifier(name))) {
    return NextResponse.json({ error: 'Paid verification requires a configured key and explicit confirmation.' }, { status: 400 })
  }
  const emails: unknown[] = Array.isArray(body?.emails) ? body.emails : []
  const label = typeof body?.label === 'string' ? body.label : undefined

  if (emails.length === 0) {
    return NextResponse.json({ error: 'No email addresses supplied' }, { status: 400 })
  }
  if (emails.length > MAX_EMAILS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Too many emails in one request (max ${MAX_EMAILS_PER_REQUEST.toLocaleString('en-US')})` },
      { status: 400 }
    )
  }

  try {
    const result = await startListVerification(
      emails,
      label,
      { store: supabaseVerificationStore, provider: getMailboxVerifier(name) },
      { lookupOnly: name === 'hygiene' || body?.lookupOnly === true, retryUnknown: body?.retryUnknown === true }
    )
    return NextResponse.json(result)
  } catch (err) {
    console.error('[leads-verify] POST failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Starting mailbox verification failed' },
      { status: 502 }
    )
  }
}
