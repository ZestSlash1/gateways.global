import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'
import { getCampaignPlacementMetrics } from '@/lib/server/inbox-placement-scanner'
import { getVisitorReputationSummary } from '@/lib/server/reputation-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export interface VisitorCampaignTelemetry {
  id: string
  name: string
  domain: string
  status: 'running' | 'paused'
  totalLeads: number
  sentCount: number
  deliveredCount: number
  openedCount: number
  repliedCount: number
  bouncedCount: number
  createdAt: string
  inboxPlacement?: {
    percentage: number | null
    totalInbox: number
    totalChecked: number
    displayString: string
    status: 'pending' | 'no_seeds' | 'complete'
  }
  reputation?: {
    status: 'Good' | 'Needs Attention' | 'Listed'
    bounceRatePercent: number
    ipListed: boolean
    hasActiveBlacklist: boolean
  }
}

export async function GET(req: NextRequest) {
  // 1. Guard route with RBAC (accepts viewer, operator, admin)
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  try {
    let campaignsRaw: any[] = []

    if (supabase) {
      const { data, error } = await supabase
        .from('campaigns')
        .select('id, name, domain, status, total_leads, sent_count, delivered_count, opened_count, replied_count, bounced_count, created_at')
        .in('status', ['running', 'paused'])
        .order('created_at', { ascending: false })

      if (!error && data) {
        campaignsRaw = data
      }
    }

    // Filter server-side and enrich with seed placement & visitor reputation
    const visitorCampaigns: VisitorCampaignTelemetry[] = []

    for (const c of campaignsRaw) {
      const cid = String(c.id)
      const placement = await getCampaignPlacementMetrics(cid).catch(() => null)
      const reputation = await getVisitorReputationSummary(cid).catch(() => null)

      visitorCampaigns.push({
        id: cid,
        name: c.name || 'Active Campaign',
        domain: c.domain || 'gateways.global',
        status: c.status as 'running' | 'paused',
        totalLeads: Number(c.total_leads || 0),
        sentCount: Number(c.sent_count || 0),
        deliveredCount: Number(c.delivered_count || 0),
        openedCount: Number(c.opened_count || 0),
        repliedCount: Number(c.replied_count || 0),
        bouncedCount: Number(c.bounced_count || 0),
        createdAt: c.created_at || new Date().toISOString(),
        inboxPlacement: placement
          ? {
              percentage: placement.overallPercentage,
              totalInbox: placement.totalInbox,
              totalChecked: placement.totalChecked,
              displayString: placement.displayString,
              status: placement.status,
            }
          : undefined,
        reputation: reputation ?? undefined,
      })
    }

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      activeCount: visitorCampaigns.length,
      campaigns: visitorCampaigns,
    })
  } catch (err) {
    console.error('[visitor-api] Error loading visitor telemetry:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
