import { NextRequest, NextResponse } from 'next/server'
import { getLatestAutomationRuns } from '@/lib/server/automation-runs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  try {
    const runs = await getLatestAutomationRuns()
    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      runs,
    })
  } catch (err) {
    console.error('[api/automations] Failed to fetch automation runs:', err)
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    )
  }
}
