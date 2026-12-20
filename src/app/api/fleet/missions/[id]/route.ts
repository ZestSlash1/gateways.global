import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { calculateMissionMetrics } from '@/lib/server/fleet-mission-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Params {
  params: Promise<{ id: string }>
}

/**
 * GET /api/fleet/missions/[id]
 * Retrieves mission details, progress, metrics, and ESP lead breakdown.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
  }

  const { data: mission, error: missionErr } = await supabase
    .from('fleet_missions')
    .select('*')
    .eq('id', id)
    .single()

  if (missionErr || !mission) {
    return NextResponse.json({ ok: false, error: 'Mission not found' }, { status: 404 })
  }

  // Count leads breakdown by ESP provider
  const { data: leads, error: leadError } = await allRows(supabase
    .from('fleet_mission_leads')
    .select('esp_provider, status')
    .eq('mission_id', id))

  if (leadError) return NextResponse.json({ ok: false, error: leadError.message }, { status: 500 })
  const espBreakdown: Record<string, number> = {
    google: 0,
    microsoft: 0,
    yahoo: 0,
    corporate: 0,
  }

  let pendingCount = 0
  let sentCount = 0
  let bouncedCount = 0

  if (leads) {
    for (const lead of leads) {
      if (espBreakdown[lead.esp_provider] !== undefined) {
        espBreakdown[lead.esp_provider]++
      }
      if (lead.status === 'pending') pendingCount++
      else if (lead.status === 'sent') sentCount++
      else if (lead.status === 'bounced') bouncedCount++
    }
  }

  const metrics = calculateMissionMetrics(
    mission.sent_count,
    mission.bounced_count,
    mission.complaint_count
  )

  return NextResponse.json({
    ok: true,
    mission,
    metrics,
    espBreakdown,
    leadCounts: {
      total: (leads || []).length,
      pending: pendingCount,
      sent: sentCount,
      bounced: bouncedCount,
    },
  })
}

/**
 * PATCH /api/fleet/missions/[id]
 * Updates mission status (e.g. 'paused', 'running') or fields.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params

  try {
    const body = await req.json()
    const allowedFields = ['status', 'title', 'subject', 'body_html', 'ai_prompt', 'ai_fallback_text']
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates[field] = body[field]
      }
    }

    const supabase = getSupabaseAdminClient()
    if (!supabase) {
      return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
    }

    const { data: mission, error: updateErr } = await supabase
      .from('fleet_missions')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (updateErr) {
      return NextResponse.json({ ok: false, error: updateErr.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, mission })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
