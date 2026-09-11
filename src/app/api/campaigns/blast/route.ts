import { NextRequest, NextResponse } from 'next/server'
import { filterSuppressed } from '@/lib/suppression'
import { checkSendAllowed } from '@/lib/ramp-guard'
import { insertAuditLog } from '@/lib/supabase'

export interface BlastRequestBody {
  campaignId: string
  action?: 'start' | 'pause' | 'resume' | 'cancel'
  domain?: string
  recipients?: string[]
  leadCount?: number
  actor?: string
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<BlastRequestBody>
    const { campaignId, action = 'start' } = body
    const domain = typeof body.domain === 'string' && body.domain.trim() ? body.domain.trim() : 'gateways.global'
    const actor = typeof body.actor === 'string' && body.actor.trim() ? body.actor.trim() : 'system'

    if (!campaignId || typeof campaignId !== 'string' || !campaignId.trim()) {
      return NextResponse.json(
        { ok: false, error: 'campaignId is required' },
        { status: 400 }
      )
    }

    const trimmedCampaignId = campaignId.trim()

    // 1. Suppression filtering & Cap enforcement (specifically for 'start' or 'resume' actions or when leads are submitted)
    let sendableRecipients: string[] = []
    let suppressedRecipients: { email: string; reason: string }[] = []
    let eligibleCount = 0

    if (Array.isArray(body.recipients) && body.recipients.length > 0) {
      const suppressionCheck = await filterSuppressed(domain, body.recipients)
      sendableRecipients = suppressionCheck.sendable
      suppressedRecipients = suppressionCheck.suppressed
      eligibleCount = sendableRecipients.length
    } else if (typeof body.leadCount === 'number' && body.leadCount > 0) {
      eligibleCount = Math.floor(body.leadCount)
    }

    // Only enforce ramp cap check if there is an intended dispatch volume (eligibleCount > 0)
    if (eligibleCount > 0 && (action === 'start' || action === 'resume')) {
      const sendCheck = await checkSendAllowed(domain, eligibleCount)

      if (eligibleCount > sendCheck.allowed) {
        // Log rejected audit attempt
        await insertAuditLog({
          actor,
          action: `blast_${action}_rejected`,
          campaign_id: trimmedCampaignId,
          detail: {
            domain,
            requested: eligibleCount,
            allowed: sendCheck.allowed,
            blocked: sendCheck.blocked,
            reason: sendCheck.reason,
            suppressedCount: suppressedRecipients.length,
            timestamp: new Date().toISOString(),
          },
        })

        // DO NOT silently truncate — return HTTP 422
        return NextResponse.json(
          {
            ok: false,
            error: 'Ramp cap exceeded for today',
            requested: eligibleCount,
            allowed: sendCheck.allowed,
            blocked: sendCheck.blocked,
            reason: sendCheck.reason,
          },
          { status: 422 }
        )
      }
    }

    // 2. Record audit_log row for blast action
    await insertAuditLog({
      actor,
      action: `blast_${action}`,
      campaign_id: trimmedCampaignId,
      detail: {
        domain,
        action,
        requestedCount: eligibleCount,
        allowedCount: eligibleCount,
        suppressedCount: suppressedRecipients.length,
        timestamp: new Date().toISOString(),
      },
    })

    const webhookUrl = process.env.N8N_GO_LIVE_WEBHOOK

    // 3. If n8n webhook is configured, attempt relay
    if (webhookUrl && webhookUrl.trim()) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            event: 'campaign_blast',
            campaignId: trimmedCampaignId,
            action,
            domain,
            recipientCount: eligibleCount,
            sendableRecipients: sendableRecipients.length > 0 ? sendableRecipients : undefined,
            suppressedCount: suppressedRecipients.length,
            timestamp: new Date().toISOString(),
          }),
        })

        if (!res.ok) {
          const errorText = await res.text().catch(() => '')
          console.warn(`[Blast API] n8n webhook returned status ${res.status}:`, errorText)
          return NextResponse.json(
            {
              ok: false,
              campaignId: trimmedCampaignId,
              error: 'n8n webhook failed',
              status: action,
            },
            { status: 502 }
          )
        }

        return NextResponse.json({
          ok: true,
          campaignId: trimmedCampaignId,
          status: action,
          dispatchedToWebhook: true,
          suppressedCount: suppressedRecipients.length,
          sendableCount: eligibleCount,
        })
      } catch (err) {
        console.warn('[Blast API] n8n webhook connection failed:', err)
        return NextResponse.json(
          {
            ok: false,
            campaignId: trimmedCampaignId,
            error: 'n8n webhook failed',
            status: action,
          },
          { status: 502 }
        )
      }
    }

    // 4. Local dev or unconfigured webhook: Return simulated success
    return NextResponse.json({
      ok: true,
      campaignId: trimmedCampaignId,
      status: action,
      simulated: true,
      suppressedCount: suppressedRecipients.length,
      sendableCount: eligibleCount,
    })
  } catch (error) {
    console.error('[Blast API] Unexpected error handling blast request:', error)
    return NextResponse.json(
      { ok: false, error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}
