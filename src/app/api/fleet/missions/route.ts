import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { assignLeadsToMission, assignUploadedLeadsToMission } from '@/lib/server/fleet-mission-service'
import { dispatchMissionCampaign } from '@/lib/server/fleet-distribution'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/fleet/missions
 * Lists missions, optionally filtered by ?dotId=...
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const { searchParams } = new URL(req.url)
  const dotId = searchParams.get('dotId')

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
  }

  let query = supabase
    .from('fleet_missions')
    .select('*')
    .order('created_at', { ascending: false })

  if (dotId) {
    query = query.eq('dot_id', dotId)
  }

  const { data, error } = await allRows(query)
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  // A mission's sending is run by its linked campaign, so its real progress
  // lives on that campaign row (the mission's own sent_count is never written).
  // Overlay the campaign's counts so the fleet board shows actual sends instead
  // of a mission stuck at 0 / N forever.
  const missions = (data || []) as Array<Record<string, unknown>>
  const campaignIds = Array.from(new Set(missions.map((m) => m.campaign_id).filter((v): v is string => typeof v === 'string')))
  if (campaignIds.length > 0) {
    const { data: campaigns, error: campErr } = await allRows(
      supabase.from('campaigns').select('id, sent_count, delivered_count, bounced_count, status').in('id', campaignIds)
    )
    if (campErr) return NextResponse.json({ ok: false, error: campErr.message }, { status: 500 })
    const byId = new Map((campaigns || []).map((c) => [c.id as string, c]))
    for (const m of missions) {
      const c = typeof m.campaign_id === 'string' ? byId.get(m.campaign_id) : undefined
      if (!c) continue
      m.sent_count = c.sent_count ?? m.sent_count
      m.bounced_count = c.bounced_count ?? m.bounced_count
      // Reflect a finished or paused send in the mission status the board reads.
      if (c.status === 'completed' && m.status === 'running') m.status = 'completed'
      else if (c.status === 'paused' && m.status === 'running') m.status = 'paused'
    }
  }

  return NextResponse.json({ ok: true, missions })
}

/**
 * POST /api/fleet/missions
 * Creates an individual Dot mission and carves out balanced leads from master pool.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json()
    const {
      dotId,
      title,
      subject,
      bodyHtml,
      aiPrompt,
      aiFallbackText,
      targetLeadCount = 100,
      uploadedLeads,
    } = body

    if (!dotId || !title || !subject || !bodyHtml) {
      return NextResponse.json(
        { ok: false, error: 'dotId, title, subject, and bodyHtml are required.' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdminClient()
    if (!supabase) {
      return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
    }

    const leadCount = Array.isArray(uploadedLeads) && uploadedLeads.length > 0
      ? uploadedLeads.length
      : Number(targetLeadCount) || 100

    const { data: mission, error: insertErr } = await supabase
      .from('fleet_missions')
      .insert({
        dot_id: dotId,
        title,
        subject,
        body_html: bodyHtml,
        ai_prompt: aiPrompt || null,
        ai_fallback_text: aiFallbackText || 'I came across your profile and wanted to connect directly.',
        target_lead_count: leadCount,
        status: 'running',
      })
      .select()
      .single()

    if (insertErr || !mission) {
      return NextResponse.json(
        { ok: false, error: insertErr?.message || 'Failed to create mission' },
        { status: 500 }
      )
    }

    // Assign leads: either directly uploaded leads or from pool. Either path
    // skips leads another Dot already has (lead-allocation.ts).
    let assignedCount = 0
    let skippedAllocated = 0
    let assignError: string | null = null
    try {
      const res =
        Array.isArray(uploadedLeads) && uploadedLeads.length > 0
          ? await assignUploadedLeadsToMission(mission.id, uploadedLeads)
          : await assignLeadsToMission(mission.id, mission.target_lead_count)
      assignedCount = res.assignedCount
      skippedAllocated = res.skippedAllocated
    } catch (assignErr) {
      console.warn(`[fleet-missions] Lead assignment failed for mission ${mission.id}:`, assignErr)
      assignError = assignErr instanceof Error ? assignErr.message : String(assignErr)
    }

    if (assignError || assignedCount === 0) {
      // A "running" mission with no leads looks launched but never sends;
      // drop it (cascades any partial lead rows) and say why.
      await supabase.from('fleet_missions').delete().eq('id', mission.id)
      const error =
        assignError ??
        (skippedAllocated > 0
          ? `All ${skippedAllocated.toLocaleString()} leads are already assigned to other Dots.`
          : 'No unassigned leads are available for this mission.')
      return NextResponse.json({ ok: false, error, skippedAllocated }, { status: assignError ? 500 : 409 })
    }

    // The audit transition fires when sent_count reaches target_lead_count, so
    // it has to match what was actually assigned.
    if (assignedCount !== mission.target_lead_count) {
      await supabase.from('fleet_missions').update({ target_lead_count: assignedCount }).eq('id', mission.id)
      mission.target_lead_count = assignedCount
    }

    // Actually send: create the Dot's campaign and dispatch its assigned leads
    // through the normal pipeline. Without this the mission just sat "running"
    // with the leads allocated and nothing ever went out. If dispatch can't
    // start (e.g. the content fails the spam gate), drop the mission so its
    // leads return to the pool instead of being stranded.
    const dispatch = await dispatchMissionCampaign(mission.id)
    if (!dispatch.ok) {
      await supabase.from('fleet_missions').delete().eq('id', mission.id)
      return NextResponse.json({ ok: false, error: dispatch.error }, { status: 422 })
    }
    mission.campaign_id = dispatch.campaignId

    return NextResponse.json({
      ok: true,
      mission,
      assignedLeads: assignedCount,
      campaignId: dispatch.campaignId,
      skippedAllocated,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
