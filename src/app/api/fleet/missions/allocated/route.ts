import { NextRequest, NextResponse } from 'next/server'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'
import { findAllocatedEmails } from '@/lib/server/lead-allocation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_EMAILS = 50000

/**
 * POST /api/fleet/missions/allocated  { emails: string[] }
 * Which of these addresses another Dot's mission already has, so the Mission
 * drawer can skip them and allocate the next unassigned rows.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const body = await req.json().catch(() => ({}))
  const emails: string[] = Array.isArray(body?.emails)
    ? body.emails.filter((e: unknown): e is string => typeof e === 'string')
    : []

  if (emails.length > MAX_EMAILS) {
    return NextResponse.json(
      { ok: false, error: `Too many emails in one request (max ${MAX_EMAILS})` },
      { status: 400 }
    )
  }

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 })
  }

  try {
    const allocated = await findAllocatedEmails(supabase, emails)
    return NextResponse.json({
      ok: true,
      allocated: Array.from(allocated.values()).map((a) => ({
        email: a.email,
        dotId: a.dotId,
        dotName: a.dotName,
        missionTitle: a.missionTitle,
      })),
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
