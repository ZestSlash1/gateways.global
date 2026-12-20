import { allRows } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { assignLeadsToMission, assignUploadedLeadsToMission } from '@/lib/server/fleet-mission-service'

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

  return NextResponse.json({ ok: true, missions: data || [] })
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

    return NextResponse.json({
      ok: true,
      mission,
      assignedLeads: assignedCount,
      skippedAllocated,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
