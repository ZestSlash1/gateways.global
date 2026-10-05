import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { renderMissionHtml } from '@/lib/server/fleet-ai-infill'
import { sendMail } from '@/lib/server/mailer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/fleet/missions/test-send
 * Dispatches a test preview email to an operator-specified recipient.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json()
    const {
      dotId,
      subject,
      bodyHtml,
      aiPrompt,
      aiFallbackText,
      testEmail,
      customVariables,
    } = body

    if (!dotId || !subject || !bodyHtml || !testEmail) {
      return NextResponse.json(
        { ok: false, error: 'dotId, subject, bodyHtml, and testEmail are required.' },
        { status: 400 }
      )
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(testEmail)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid test email address format.' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdminClient()
    if (!supabase) {
      return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
    }

    // 1. Fetch Dot persona & associated mailbox
    const { data: agent, error: agentErr } = await supabase
      .from('fleet_agents')
      .select('id, dot_id, display_name, title, signature_html, mailboxes(email)')
      .eq('dot_id', dotId)
      .single()

    if (agentErr || !agent) {
      return NextResponse.json({ ok: false, error: 'Dot agent not found' }, { status: 404 })
    }

    const fromEmail = (agent as any).mailboxes?.email || 'hello@getgatewaysglobal.com'

    // 2. Render HTML with test lead variables & AI infill
    const sampleLead = {
      firstName: customVariables?.firstName || 'Jane',
      lastName: customVariables?.lastName || 'Doe',
      company: customVariables?.company || 'Acme Corporation',
      jobTitle: customVariables?.jobTitle || 'VP of Growth',
      email: testEmail,
      date: customVariables?.date,
      amount: customVariables?.amount,
    }

    const renderedHtml = await renderMissionHtml(bodyHtml, {
      lead: sampleLead,
      persona: {
        displayName: agent.display_name,
        title: agent.title || undefined,
        signatureHtml: agent.signature_html || undefined,
      },
      customVariables,
      aiPrompt,
      aiFallbackText,
    })


    // 3. Dispatch test email over SMTP
    const result = await sendMail({
      from: fromEmail,
      to: testEmail,
      subject: `[TEST PREVIEW] ${subject}`,
      html: renderedHtml,
    })

    return NextResponse.json({
      ok: true,
      sentTo: testEmail,
      from: fromEmail,
      messageId: result.messageId,
      renderedHtml,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
