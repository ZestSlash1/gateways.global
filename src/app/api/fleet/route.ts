import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import {
  listFleetAgents,
  syncFleetWithMailboxes,
  calculatePacedDelays,
} from '@/lib/server/fleet-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/fleet
 * Returns all fleet agents, status, and calculated pacing metrics for 1,000 sends/day.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const agents = await listFleetAgents()
    const activeDots = agents.filter((a) => a.isActive)
    const activeDotCount = activeDots.length

    // Target 1,000 emails/day across daylight hours (10 hours)
    const pacing = calculatePacedDelays({
      targetDailyVolume: 1000,
      activeDotCount,
      daylightHours: 10,
    })

    const totalSentToday = agents.reduce((sum, a) => sum + (a.sentToday || 0), 0)
    const totalDailyCapacity = activeDots.reduce((sum, a) => sum + (a.dailyLimit || 20), 0)

    return NextResponse.json({
      ok: true,
      agents,
      pacing,
      stats: {
        totalAgents: agents.length,
        activeAgents: activeDotCount,
        sentToday: totalSentToday,
        targetDailyVolume: 1000,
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
 * Syncs unmapped Mailcow mailboxes to new Dot personas.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse

  try {
    const body = await req.json().catch(() => ({}))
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
