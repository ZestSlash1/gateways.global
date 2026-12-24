import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { supabase } from '@/lib/supabase'
import { getCampaignPlacementMetrics } from '@/lib/server/inbox-placement-scanner'
import { getVisitorReputationSummary, type VisitorReputationSummary } from '@/lib/server/reputation-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export interface VisitorCampaignTelemetry {
  id: string
  name: string
  /** Domains of the mailboxes this campaign sends from (not the workspace key). */
  sendingDomains: string[]
  status: 'running' | 'paused'
  totalLeads: number
  sentCount: number
  deliveredCount: number
  openedCount: number
  clickedCount: number
  /** Opens are only counted when the campaign turned open tracking on. */
  trackOpens: boolean
  bouncedCount: number
  createdAt: string
  inboxPlacement?: {
    percentage: number | null
    totalInbox: number
    totalChecked: number
    displayString: string
    status: 'pending' | 'no_seeds' | 'complete'
  }
  /** Absent when it couldn't be computed (the card then says so). */
  reputation?: VisitorReputationSummary
}

export async function GET(req: NextRequest) {
  // 1. Guard route with RBAC (accepts viewer, operator, admin)
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  try {
    let campaignsRaw: any[] = []

    if (!supabase) throw new Error('Supabase is not configured')
    // A failed read is an error, not "No Blast Currently Running".
    const { data, error } = await allRows(supabase
      .from('campaigns')
      .select('id, name, status, total_leads, sent_count, delivered_count, opened_count, clicked_count, bounced_count, throttling, created_at')
      .in('status', ['running', 'paused'])
      .order('created_at', { ascending: false }))
    if (error) throw new Error(`campaigns read failed: ${error.message}`)
    campaignsRaw = data || []

    // Filter server-side and enrich with seed placement & visitor reputation
    const visitorCampaigns: VisitorCampaignTelemetry[] = []

    for (const c of campaignsRaw) {
      const cid = String(c.id)
      const placement = await getCampaignPlacementMetrics(cid).catch(() => null)
      const reputation = await getVisitorReputationSummary(cid).catch((err) => {
        console.error('[visitor-api] reputation summary failed:', err)
        return null
      })
      const selected: string[] = Array.isArray(c.throttling?.selectedMailboxes) ? c.throttling.selectedMailboxes : []

      visitorCampaigns.push({
        id: cid,
        name: c.name || 'Active Campaign',
        sendingDomains: Array.from(new Set(selected.map((e) => String(e).split('@')[1]).filter(Boolean))).sort(),
        status: c.status as 'running' | 'paused',
        totalLeads: Number(c.total_leads || 0),
        sentCount: Number(c.sent_count || 0),
        deliveredCount: Number(c.delivered_count || 0),
        openedCount: Number(c.opened_count || 0),
        clickedCount: Number(c.clicked_count || 0),
        trackOpens: Boolean(c.throttling?.trackOpens),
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
