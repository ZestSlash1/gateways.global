import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import {
  evaluatePostmasterReadiness,
  getDomainPostmasterData,
  recordPostmasterMetrics,
  type PostmasterReputation,
} from '@/lib/server/postmaster-service'
import { z } from 'zod'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const postmasterUpdateSchema = z.object({
  domain: z.string().min(3),
  reputation: z.enum(['HIGH', 'MEDIUM', 'LOW', 'BAD', 'UNKNOWN']),
  userReportedSpamRate: z.number().min(0).max(1).nullable().optional(),
  spfSuccessRate: z.number().min(0).max(1).nullable().optional(),
  dkimSuccessRate: z.number().min(0).max(1).nullable().optional(),
  dmarcSuccessRate: z.number().min(0).max(1).nullable().optional(),
  verificationTxt: z.string().nullable().optional(),
})

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const url = new URL(req.url)
  const domain = url.searchParams.get('domain')?.trim() || 'gateways.global'

  try {
    const data = await getDomainPostmasterData(domain)
    const evaluation = await evaluatePostmasterReadiness(domain)

    return NextResponse.json({
      ok: true,
      domain,
      data,
      evaluation,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to retrieve Postmaster data' },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  const rawBody = await req.json().catch(() => ({}))
  const parsed = postmasterUpdateSchema.safeParse(rawBody)

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  try {
    const record = await recordPostmasterMetrics(parsed.data)
    const evaluation = await evaluatePostmasterReadiness(record.domain)

    return NextResponse.json({
      ok: true,
      record,
      evaluation,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update Postmaster metrics' },
      { status: 500 }
    )
  }
}
