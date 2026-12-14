import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { scanContentQuality } from '@/lib/server/content-quality-scanner'
import { z } from 'zod'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const contentQualitySchema = z.object({
  subject: z.string().optional().default(''),
  bodyHtml: z.string().optional().default(''),
  bodyText: z.string().optional().default(''),
})

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const rawBody = await req.json().catch(() => ({}))
  const parsed = contentQualitySchema.safeParse(rawBody)

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const result = scanContentQuality(parsed.data)

  return NextResponse.json({
    ok: true,
    result,
  })
}
