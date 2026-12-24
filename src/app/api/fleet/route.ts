import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import {
  listFleetAgents,
  syncFleetWithMailboxes,
  calculatePacedDelays,
} from '@/lib/server/fleet-service'
import {
  getActiveMissionForDot,
  assignLeadsToMission,
} from '@/lib/server/fleet-mission-service'
import { dispatchMissionCampaign } from '@/lib/server/fleet-distribution'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/fleet
 * Returns all fleet agents, status, and calculated pacing metrics for 10,000 sends/day.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const agents = await listFleetAgents()
    const activeDots = agents.filter((a) => a.isActive)
    const activeDotCount = activeDots.length
    const targetDailyVolume = 10000

    // Target 10,000 emails/day across daylight hours (10 hours)
    const pacing = calculatePacedDelays({
      targetDailyVolume,
      activeDotCount,
      daylightHours: 10,
    })

    const totalSentToday = agents.reduce((sum, a) => sum + (a.sentToday || 0), 0)
    const totalDailyCapacity = activeDots.reduce((sum, a) => sum + (a.dailyLimit || 200), 0)

    return NextResponse.json({
      ok: true,
      agents,
      pacing,
      stats: {
        totalAgents: agents.length,
        activeAgents: activeDotCount,
        sentToday: totalSentToday,
        targetDailyVolume,
        dailyCapacity: totalDailyCapacity,
      },
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

/**
 * POST /api/fleet
 * Action dispatch:
 * - 'hit-go' / 'launch-all': Dispatches outreach missions across all active Dots simultaneously (10,000 capacity).
 * - 'sync' (default): Syncs unmapped Mailcow mailboxes to new Dot personas.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json().catch(() => ({}))

    // BULK DISPATCH: "Hit Go" across the whole active fleet
    if (body.action === 'hit-go' || body.action === 'launch-all') {
      const agents = await listFleetAgents()
      const activeAgents = agents.filter((a) => a.isActive)

      if (activeAgents.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'No active Dots available to launch.' },
          { status: 400 }
        )
      }

      const defaultSubject = body.subject?.trim() || 'Strategic Partnership Inquiry'
      const defaultBodyHtml =
        body.bodyHtml?.trim() ||
        `<p>Hi {{firstName}},</p><p>Wanted to connect regarding your team's initiatives at {{company}}.</p><p>{{signature}}</p>`
      const targetQuotaPerDot = Math.min(200, Math.max(10, Number(body.targetQuotaPerDot) || 200))
      const supabase = getSupabaseAdminClient()

      if (!supabase) {
        return NextResponse.json(
          { ok: false, error: 'Database service unavailable' },
          { status: 500 }
        )
      }

      let launchedCount = 0
      const errors: string[] = []

      for (const agent of activeAgents) {
        try {
          // Check if Dot already has an active running mission
          const existing = await getActiveMissionForDot(agent.dotId)
          if (existing && (existing.status === 'running' || existing.status === 'auditing')) {
            continue
          }

          const title = `${agent.displayName}'s 10k Fleet Sprint`

          const { data: mission, error: missionErr } = await supabase
            .from('fleet_missions')
            .insert({
              dot_id: agent.dotId,
              title,
              subject: defaultSubject,
              body_html: defaultBodyHtml,
              ai_prompt: body.aiPrompt || 'Personalize introduction based on title and company',
              ai_fallback_text: body.aiFallbackText || 'Noticed your team’s recent engineering expansion.',
              target_lead_count: targetQuotaPerDot,
              status: 'running',
            })
            .select()
            .single()

          if (missionErr || !mission) {
            errors.push(`Failed to initialize mission for ${agent.displayName}: ${missionErr?.message}`)
            continue
          }

          // Carve out and assign balanced leads from pool
          const assigned = await assignLeadsToMission(mission.id, targetQuotaPerDot)
          if (assigned.assignedCount === 0) {
            // No unassigned leads left for this Dot; drop the empty mission.
            await supabase.from('fleet_missions').delete().eq('id', mission.id)
            continue
          }
          // Actually send: create the Dot's campaign and dispatch. Previously
          // Hit Go stopped here, so the whole fleet "launched" without a single
          // email going out.
          const dispatch = await dispatchMissionCampaign(mission.id)
          if (!dispatch.ok) {
            await supabase.from('fleet_missions').delete().eq('id', mission.id)
            errors.push(`${agent.displayName}: ${dispatch.error}`)
            continue
          }
          launchedCount++
        } catch (err) {
          errors.push(`Error launching ${agent.displayName}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }

      return NextResponse.json({
        ok: true,
        message: `Successfully launched ${launchedCount} Dots on high-velocity outreach sprints!`,
        launchedCount,
        totalActive: activeAgents.length,
        errors: errors.length > 0 ? errors : undefined,
      })
    }

    // DEFAULT ACTION: Sync unmapped mailboxes to new Dot personas
    const result = await syncFleetWithMailboxes({
      defaultTitle: body.defaultTitle,
    })

    return NextResponse.json({
      ok: true,
      message: `Synchronized fleet: ${result.created} new Dots created, ${result.total} total mailboxes.`,
      result,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
