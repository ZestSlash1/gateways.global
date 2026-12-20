import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { decideProposal } from '@/lib/server/agent-bridge'
import { sendMail } from '@/lib/server/mailer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export interface FleetReplyItem {
  id: string
  mailbox: string
  fromEmail: string
  dotName: string
  subject: string
  snippet: string
  kind: 'human' | 'auto' | 'unsubscribe'
  receivedAt: string
  campaignId?: string
  proposalId?: string
  proposalStatus?: 'pending' | 'executed' | 'rejected' | 'failed' | 'expired'
  draftBody?: string
}

/**
 * GET /api/fleet/replies
 * Returns all recent inbound prospect replies, joined with the receiving Dot persona
 * and approval proposal status.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 503 })
  }

  try {
    // 1. Fetch recent email replies
    const { data: replies, error: replyErr } = await supabase
      .from('email_replies')
      .select('id, mailbox, from_email, subject, snippet, kind, received_at, campaign_id, message_id')
      .order('received_at', { ascending: false })
      .limit(100)

    if (replyErr) {
      return NextResponse.json({ ok: false, error: replyErr.message }, { status: 500 })
    }

    // 2. Fetch fleet agents for mailbox -> persona mapping
    const { data: fleetRows, error: fleetError } = await allRows(supabase
      .from('fleet_agents')
      .select('mailbox_id, display_name'))

    if (fleetError) throw fleetError
    const { data: mailboxes, error: mailboxError } = await allRows(supabase
      .from('mailboxes')
      .select('id, email'))

    if (mailboxError) throw mailboxError
    const mailboxToDotName = new Map<string, string>()
    const mailboxIdToName = new Map((fleetRows || []).map((f: any) => [f.mailbox_id, f.display_name]))
    for (const mb of mailboxes || []) {
      const dotName = mailboxIdToName.get(mb.id)
      if (dotName) {
        mailboxToDotName.set(mb.email.toLowerCase(), dotName)
      }
    }

    // 3. Fetch recent proposals for reply_dispatch status matching
    const { data: proposals, error: proposalError } = await supabase
      .from('agent_action_proposals')
      .select('id, status, payload, created_at')
      .order('created_at', { ascending: false })
      .limit(100)

    if (proposalError) throw proposalError
    const proposalByFromEmail = new Map<string, { id: string; status: string; draftBody?: string }>()
    for (const p of proposals || []) {
      const payload = p.payload as any
      if (payload?.type === 'reply_dispatch' && payload?.prospectEmail) {
        const key = `${payload.prospectEmail.toLowerCase()}:${(payload.mailboxEmail || '').toLowerCase()}`
        if (!proposalByFromEmail.has(key)) {
          proposalByFromEmail.set(key, {
            id: p.id,
            status: p.status,
            draftBody: payload.draftBody,
          })
        }
      }
    }

    const items: FleetReplyItem[] = (replies || []).map((r: any) => {
      const normFrom = (r.from_email || '').toLowerCase()
      const normMb = (r.mailbox || '').toLowerCase()
      const dotName = mailboxToDotName.get(normMb) || normMb.split('@')[0] || 'Outreach Dot'
      const key = `${normFrom}:${normMb}`
      const prop = proposalByFromEmail.get(key)

      return {
        id: r.id,
        mailbox: r.mailbox,
        fromEmail: r.from_email,
        dotName,
        subject: r.subject || '(no subject)',
        snippet: r.snippet || '',
        kind: r.kind || 'human',
        receivedAt: r.received_at,
        campaignId: r.campaign_id || undefined,
        proposalId: prop?.id,
        proposalStatus: (prop?.status as any) || undefined,
        draftBody: prop?.draftBody,
      }
    })

    return NextResponse.json({ ok: true, replies: items })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

/**
 * POST /api/fleet/replies
 * Allows operators to approve & send or reject a proposed reply draft directly from the triage UI.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 503 })
  }

  try {
    const body = await req.json().catch(() => null)
    const { action, proposalId } = body || {}

    if (!proposalId || (action !== 'approve' && action !== 'reject')) {
      return NextResponse.json(
        { ok: false, error: 'Invalid payload: proposalId and action ("approve" | "reject") required.' },
        { status: 400 }
      )
    }

    const { data: proposal } = await supabase
      .from('agent_action_proposals')
      .select('*')
      .eq('id', proposalId)
      .maybeSingle()

    if (!proposal) {
      return NextResponse.json({ ok: false, error: 'Proposal not found' }, { status: 404 })
    }

    if (proposal.status !== 'pending') {
      return NextResponse.json({ ok: false, error: `Proposal already ${proposal.status}` }, { status: 409 })
    }

    const actor = auth.user?.email || 'operator'

    if (action === 'approve') {
      const payload = proposal.payload as any

      // Send the approved email
      await sendMail({
        to: payload.prospectEmail,
        from: payload.mailboxEmail,
        subject: payload.subject,
        text: payload.draftBody,
        html: `<p style="white-space: pre-line; font-family: sans-serif; font-size: 14px; color: #1e293b;">${payload.draftBody}</p>`,
      })

      // Update proposal state
      await supabase
        .from('agent_action_proposals')
        .update({
          status: 'executed',
          decided_by: actor,
          decided_at: new Date().toISOString(),
          result: { sentAt: new Date().toISOString(), by: actor },
        })
        .eq('id', proposalId)

      return NextResponse.json({
        ok: true,
        message: `Reply sent to ${payload.prospectEmail}!`,
        status: 'executed',
      })
    } else {
      // Reject proposal
      await supabase
        .from('agent_action_proposals')
        .update({
          status: 'rejected',
          decided_by: actor,
          decided_at: new Date().toISOString(),
        })
        .eq('id', proposalId)

      return NextResponse.json({
        ok: true,
        message: 'Proposal rejected.',
        status: 'rejected',
      })
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
