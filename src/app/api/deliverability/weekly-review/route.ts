import { NextRequest, NextResponse } from 'next/server'
import { generateWeeklyDeliverabilityReview } from '@/lib/server/deliverability-review'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const daysParam = searchParams.get('days')
    const parsedDays = daysParam ? parseInt(daysParam, 10) : 7
    const days = Math.min(90, Math.max(1, Number.isNaN(parsedDays) ? 7 : parsedDays))

    const summary = await generateWeeklyDeliverabilityReview(days)

    return NextResponse.json(summary, { status: 200 })
  } catch (err) {
    console.error('[deliverability/weekly-review] GET error:', err)
    return NextResponse.json(
      { error: 'Failed to generate weekly deliverability review', message: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
