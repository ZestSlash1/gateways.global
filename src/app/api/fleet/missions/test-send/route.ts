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
      agentEmail,
      subject,
      bodyHtml,
      aiPrompt,
      aiFallbackText,
      testEmail: rawTestEmail,
      testRecipientEmail,
      customVariables,
    } = body

    const targetDotId = dotId
    const testEmail = (rawTestEmail || testRecipientEmail || '').trim()

    if ((!targetDotId && !agentEmail) || !subject || !bodyHtml || !testEmail) {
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
    let agent: any = null
    if (targetDotId) {
      const { data, error: agentErr } = await supabase
        .from('fleet_agents')
        .select('id, dot_id, display_name, title, signature_html, mailboxes(email)')
        .eq('dot_id', targetDotId)
        .single()
      if (!agentErr && data) {
        agent = data
      }
    }

    if (!agent && agentEmail) {
      const { data: mb } = await supabase
        .from('mailboxes')
        .select('id, email')
        .eq('email', agentEmail)
        .single()
      if (mb) {
        const { data: fa } = await supabase
          .from('fleet_agents')
          .select('id, dot_id, display_name, title, signature_html')
          .eq('mailbox_id', mb.id)
          .single()
        if (fa) {
          agent = { ...fa, mailboxes: { email: mb.email } }
        }
      }
    }

    if (!agent) {
      return NextResponse.json({ ok: false, error: 'Dot agent not found' }, { status: 404 })
    }

    const fromEmail = agent.mailboxes?.email || agentEmail || 'hello@getgatewaysglobal.com'

    // 2. Render HTML with test lead variables & AI infill
    const sampleLead = {
      firstName: customVariables?.firstName || 'Jane',
      lastName: customVariables?.lastName || 'Doe',
      company: customVariables?.company || 'Acme Corporation',
      jobTitle: customVariables?.jobTitle || 'VP of Growth',
      email: testEmail,
      date: customVariables?.date || customVariables?.meetingDate || 'Thursday, Oct 15 at 2:00 PM EST',
      amount: customVariables?.amount || '$5,000',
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
      aiFallbackText: aiFallbackText || 'I came across your profile and wanted to connect directly.',
    })

    const renderedSubject = subject
      .replace(/\{\{\s*company\s*\}\}/gi, sampleLead.company || 'your company')
      .replace(/\{\{\s*firstName\s*\}\}/gi, sampleLead.firstName || 'there')
      .replace(/\{\{\s*first_name\s*\}\}/gi, sampleLead.firstName || 'there')
      .replace(/\{\{\s*date\s*\}\}/gi, sampleLead.date || 'this week')
      .replace(/\{\{\s*meetingDate\s*\}\}/gi, sampleLead.date || 'this week')
      .replace(/\{\{\s*amount\s*\}\}/gi, sampleLead.amount || '$5,000')

    // 3. Dispatch test email over SMTP
    const result = await sendMail({
      from: fromEmail,
      to: testEmail,
      subject: `[TEST PREVIEW] ${renderedSubject}`,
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
