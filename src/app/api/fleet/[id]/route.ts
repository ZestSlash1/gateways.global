import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireRole, getSupabaseAdminClient } from '@/lib/server/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const patchSchema = z
  .object({
    is_active: z.boolean().optional(),
    display_name: z.string().min(1).max(100).optional(),
    title: z.string().max(100).optional(),
    signature_html: z.string().max(5000).optional(),
  })
  .strict()

/**
 * PATCH /api/fleet/[id]
 * Updates persona details or toggles active status.
 */
export async function PATCH(req: NextRequest, { params }: RouteContext<'/api/fleet/[id]'>) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params
  const body = await req.json().catch(() => null)
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid update payload', details: parsed.error.format() }, { status: 400 })
  }

  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 })
  }

  try {
    const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (parsed.data.is_active !== undefined) updateFields.is_active = parsed.data.is_active
    if (parsed.data.display_name !== undefined) updateFields.display_name = parsed.data.display_name
    if (parsed.data.title !== undefined) updateFields.title = parsed.data.title
    if (parsed.data.signature_html !== undefined) updateFields.signature_html = parsed.data.signature_html

    const isUuid = id.length === 36 && id.includes('-')
    const query = isUuid
      ? supabase.from('fleet_agents').update(updateFields).eq('id', id).select().single()
      : supabase.from('fleet_agents').update(updateFields).eq('dot_id', id).select().single()

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, agent: data })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/fleet/[id]
 * Removes Dot from fleet.
 */
export async function DELETE(req: NextRequest, { params }: RouteContext<'/api/fleet/[id]'>) {
  const auth = await requireRole(req, 'admin')
  if (auth.errorResponse) return auth.errorResponse

  const { id } = await params
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 })
  }

  try {
    const isUuid = id.length === 36 && id.includes('-')
    const query = isUuid
      ? supabase.from('fleet_agents').delete().eq('id', id)
      : supabase.from('fleet_agents').delete().eq('dot_id', id)

    const { error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, message: 'Agent removed from fleet.' })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
