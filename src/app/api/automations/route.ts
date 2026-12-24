import { NextRequest, NextResponse } from 'next/server'
import { getLatestAutomationRuns } from '@/lib/server/automation-runs'
import { requireRole } from '@/lib/server/auth'
import { runnerAlerts, runnerHealth } from '@/lib/server/runner-health'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  const alerts: string[] = []
  let runs: Awaited<ReturnType<typeof getLatestAutomationRuns>> = {}
  try {
    runs = await getLatestAutomationRuns()
  } catch {
    alerts.push('Database activity unavailable. Runner reports are shown independently.')
  }
  const jobs = await runnerHealth(runs)
  return NextResponse.json({
    ok: true, timestamp: new Date().toISOString(), runs, jobs,
    alerts: [...alerts, ...runnerAlerts(jobs)],
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
