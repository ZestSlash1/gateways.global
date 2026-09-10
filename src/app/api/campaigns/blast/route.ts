import { NextRequest, NextResponse } from 'next/server'

interface BlastRequestBody {
  campaignId: string
  action?: 'start' | 'pause' | 'resume' | 'cancel'
  domain?: string
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Partial<BlastRequestBody>
    const { campaignId, action = 'start' } = body
    const domain = typeof body.domain === 'string' && body.domain.trim() ? body.domain.trim() : 'gateways.global'

    if (!campaignId || typeof campaignId !== 'string' || !campaignId.trim()) {
      return NextResponse.json(
        { ok: false, error: 'campaignId is required' },
        { status: 400 }
      )
    }

    const webhookUrl = process.env.N8N_GO_LIVE_WEBHOOK

    // If n8n webhook is configured, attempt relay
    if (webhookUrl && webhookUrl.trim()) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            event: 'campaign_blast',
            campaignId: campaignId.trim(),
            action,
            domain,
            timestamp: new Date().toISOString(),
          }),
        })

        if (!res.ok) {
          const errorText = await res.text().catch(() => '')
          console.warn(`[Blast API] n8n webhook returned status ${res.status}:`, errorText)
          return NextResponse.json(
            {
              ok: false,
              campaignId: campaignId.trim(),
              error: 'n8n webhook failed',
              status: action,
            },
            { status: 502 }
          )
        }

        return NextResponse.json({
          ok: true,
          campaignId: campaignId.trim(),
          status: action,
          dispatchedToWebhook: true,
        })
      } catch (err) {
        console.warn('[Blast API] n8n webhook connection failed:', err)
        return NextResponse.json(
          {
            ok: false,
            campaignId: campaignId.trim(),
            error: 'n8n webhook failed',
            status: action,
          },
          { status: 502 }
        )
      }
    }

    // Local dev or unconfigured webhook: Return simulated success
    return NextResponse.json({
      ok: true,
      campaignId: campaignId.trim(),
      status: action,
      simulated: true,
    })
  } catch (error) {
    console.error('[Blast API] Unexpected error handling blast request:', error)
    return NextResponse.json(
      { ok: false, error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}
