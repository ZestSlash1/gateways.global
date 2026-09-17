import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { blastRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import {
  createCampaign,
  startCampaign,
  pauseCampaign,
  cancelCampaign,
  getCampaign,
  type ListmonkCampaign,
  type ListmonkCreateCampaignInput,
} from '@/lib/listmonk'
import { isSmtpConfigured } from '@/lib/server/mailer'
import { dispatchBlastDirect } from '@/lib/server/blast-worker'
import { updateCampaignStatus, fetchLeads } from '@/lib/supabase'
import { checkWarmupAllowed } from '@/lib/warmup-guard'

export async function POST(req: NextRequest) {
  // 1. RBAC authentication guard (first statement)
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Enforce rate limiting (campaign_start: 5/min)
  const rateLimit = await enforceRateLimit(req, 'campaign_start', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 3. Request body parsing and validation via Zod
  const rawBody = await req.json().catch(() => ({}))
  const parsed = blastRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const {
    campaignId,
    action = 'start',
    domain = 'gateways.global',
    name,
    subject,
    body,
    bodyTemplate,
    lists = [1],
    template_id,
    from_email,
    leadCount,
  } = parsed.data

  // Direct-SMTP path: used whenever Listmonk isn't configured on this
  // deployment (mailcow is dialed directly instead). campaignId here is the
  // Supabase `campaigns` row id, not a Listmonk numeric id.
  if (!process.env.LISTMONK_API_URL && isSmtpConfigured()) {
    const id = String(campaignId)

    if (action === 'pause' || action === 'cancel') {
      await updateCampaignStatus(id, action === 'pause' ? 'paused' : 'completed')
      return NextResponse.json({ ok: true, campaignId: id, status: action === 'pause' ? 'paused' : 'completed' })
    }

    const sendingMailbox = from_email || process.env.SMTP_USER || `dispatch@${domain}`
    const leads = (await fetchLeads(domain)).filter((l) => l.status === 'active')
    const requestedCount = leadCount || leads.length || 1

    // Check warmup quota for sending mailbox
    const warmupCheck = await checkWarmupAllowed(sendingMailbox, requestedCount)
    if (warmupCheck.remaining === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: warmupCheck.reason || `Today's warmup cap for ${sendingMailbox} is completely exhausted.`,
          allowed: 0,
          blocked: requestedCount,
          warmup: warmupCheck,
        },
        { status: 429 }
      )
    }

    await updateCampaignStatus(id, 'running')

    // Fire-and-forget: a real blast runs for minutes-to-hours under throttling,
    // far longer than an HTTP request should stay open. The dashboard polls
    // campaigns/send_stats separately to reflect progress.
    dispatchBlastDirect({
      campaignId: id,
      domain,
      subject: subject || `Dispatch Notification - ${domain}`,
      bodyTemplate: bodyTemplate || body || '',
      throttling: {
        minDelaySeconds: 20,
        maxDelaySeconds: 45,
        maxPerHour: 180,
      },
      leadCount,
      fromMailbox: sendingMailbox,
    }).catch((err) => {
      console.error('[Blast Route] Direct SMTP dispatch failed:', err)
    })

    return NextResponse.json({
      ok: true,
      campaignId: id,
      status: 'running',
      allowed: warmupCheck.allowed,
      queuedRemainder: warmupCheck.blocked,
      warning: warmupCheck.blocked > 0 ? warmupCheck.reason : undefined,
      warmup: {
        cap: warmupCheck.cap,
        rampDay: warmupCheck.rampDay,
        sentToday: warmupCheck.sentToday,
        remainingToday: warmupCheck.allowed,
      },
    })
  }

  try {
    let campaign: ListmonkCampaign | null = null
    const numericId = typeof campaignId === 'number' ? campaignId : parseInt(String(campaignId), 10)

    // Attempt to load existing campaign from Listmonk if numeric ID is valid
    if (!isNaN(numericId) && numericId > 0) {
      try {
        campaign = await getCampaign(numericId)
      } catch {
        // Not found by ID in Listmonk, will create below if creating
      }
    }

    // If campaign does not exist yet, create it via Listmonk client
    if (!campaign) {
      const createInput: ListmonkCreateCampaignInput = {
        name: name || `Campaign ${campaignId}`,
        subject: subject || `Dispatch Notification - ${domain}`,
        lists: lists.length > 0 ? lists : [1],
        body: body || bodyTemplate || '',
        from_email: from_email || `dispatch@${domain}`,
        template_id,
      }
      campaign = await createCampaign(createInput)
    }

    // Execute requested campaign status transition
    if (action === 'start' || action === 'resume') {
      await startCampaign(campaign.id)
      campaign.status = 'running'
    } else if (action === 'pause') {
      await pauseCampaign(campaign.id)
      campaign.status = 'paused'
    } else if (action === 'cancel') {
      await cancelCampaign(campaign.id)
      campaign.status = 'cancelled'
    }

    // Return Listmonk campaign details
    return NextResponse.json({
      ok: true,
      campaignId: campaign.id,
      status: campaign.status,
      campaign,
    })
  } catch (error) {
    console.error('[Blast Route] Listmonk proxy operation failed:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Listmonk operation failed',
        campaignId,
      },
      { status: 502 }
    )
  }
}
