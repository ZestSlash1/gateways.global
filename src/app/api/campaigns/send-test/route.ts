import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { sendTestEmailRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import { sendMail, isSmtpConfigured } from '@/lib/server/mailer'
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl } from '@/lib/server/unsubscribe-link'
import { resolveSpintax, interpolateVariables } from '@/lib/blast-utils'
import { checkWarmupAllowed, recordWarmupSent } from '@/lib/warmup-guard'

export async function POST(request: NextRequest) {
  // 1. RBAC authentication guard (first statement)
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Enforce rate limit
  const rateLimit = await enforceRateLimit(request, 'test_email', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 3. Validate request body
  const rawBody = await request.json().catch(() => ({}))
  const parsed = sendTestEmailRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  if (!isSmtpConfigured()) {
    return NextResponse.json(
      { error: 'Direct SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD)' },
      { status: 501 }
    )
  }

  const { to, domain, subject, bodyTemplate, from } = parsed.data
  const sendingMailbox = from || process.env.SMTP_USER || `dispatch@${domain || 'gateways.global'}`

  // Enforce warmup quota before sending
  const warmupCheck = await checkWarmupAllowed(sendingMailbox, 1)
  if (warmupCheck.allowed === 0) {
    return NextResponse.json(
      {
        success: false,
        error: warmupCheck.reason || `Today's warmup cap for ${sendingMailbox} is completely exhausted.`,
        warmup: warmupCheck,
      },
      { status: 429 }
    )
  }

  const sampleData = {
    firstName: 'Alex',
    lastName: 'Sample',
    company: 'Example Co',
    email: to,
    UnsubscribeURL: buildUnsubscribeUrl(to, undefined, sendingMailbox),
    unsubscribe_url: buildUnsubscribeUrl(to, undefined, sendingMailbox),
  }

  const resolvedSubject = interpolateVariables(
    resolveSpintax(subject || `Test send from ${domain || 'gateways.global'}`),
    sampleData
  )
  const resolvedBody = interpolateVariables(
    resolveSpintax(bodyTemplate || 'This is a test dispatch confirming direct SMTP delivery is working.'),
    sampleData
  )

  try {
    const result = await sendMail({
      to,
      subject: resolvedSubject,
      html: resolvedBody.includes('<') ? resolvedBody : undefined,
      text: resolvedBody.includes('<') ? undefined : resolvedBody,
      headers: { 'X-Dispatch-Test': 'true', ...buildListUnsubscribeHeaders(to, undefined, sendingMailbox) },
      from: sendingMailbox,
    })

    // Record warmup sent against sending mailbox quota
    await recordWarmupSent(sendingMailbox, 1)

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
      warmup: {
        cap: warmupCheck.cap,
        rampDay: warmupCheck.rampDay,
        sentToday: warmupCheck.sentToday + 1,
        remaining: Math.max(0, warmupCheck.cap - warmupCheck.sentToday - 1),
      },
    })
  } catch (err) {
    console.error('[send-test] SMTP send failed:', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    )
  }
}
