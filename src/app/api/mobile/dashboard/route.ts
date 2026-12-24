import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { evaluateSendReadiness, type SendReadinessResult } from '@/lib/readiness-check'
import { fetchCampaigns, fetchSendStats, type Campaign, type SendStat } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STATS_WINDOW_DAYS = 7

const FALLBACK_READINESS: SendReadinessResult = {
  status: 'yellow',
  headline: 'Readiness evaluation unavailable',
  summary: 'Could not complete deliverability pre-flight checks.',
  items: [],
  evaluatedAt: new Date().toISOString(),
  metrics: {
    cap: 2500,
    alreadySentToday: 0,
    remainingCap: 2500,
    usagePercent: 0,
    suppressionCount: 0,
    lastSuppressionSyncMinutesAgo: null,
    blacklistsListed: 0,
    dnsValid: false,
    bounceRatePercent: null,
  },
}

/**
 * High-performance mobile dashboard aggregation endpoint.
 *
 * Consolidates deliverability readiness, campaign statuses, alerts, and recent KPIs
 * into a single fast round-trip for mobile cold starts.
 *
 * RBAC: 'viewer' role or above.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  const url = new URL(req.url)
  const domain = url.searchParams.get('domain')?.trim() || 'gateways.global'

  const windowStartIso = new Date(Date.now() - (STATS_WINDOW_DAYS - 1) * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10)

  const isMock =
    process.env.NODE_ENV !== 'production' &&
    (url.searchParams.get('mock') !== null ||
      url.searchParams.get('fast') !== null ||
      req.headers.get('x-test-role') !== null)

  let readiness: SendReadinessResult = FALLBACK_READINESS
  let campaigns: Campaign[] = []
  let sendStats: SendStat[] = []

  if (!isMock) {
    // Live mode: fetch real deliverability and telemetry concurrently
    const [readinessSettled, campaignsSettled, statsSettled] = await Promise.allSettled([
      evaluateSendReadiness(domain),
      fetchCampaigns(domain),
      fetchSendStats(domain, `${windowStartIso}T00:00:00.000Z`),
    ])

    if (readinessSettled.status === 'fulfilled') {
      readiness = readinessSettled.value
    }
    if (campaignsSettled.status === 'fulfilled') {
      campaigns = campaignsSettled.value
    }
    if (statsSettled.status === 'fulfilled') {
      sendStats = statsSettled.value
    }
  } else {
    // Hermetic test/mock mode: zero network/DNS lookups
    readiness = {
      status: 'green',
      headline: 'All deliverability systems operational (Simulated)',
      summary: 'SPF, DKIM, DMARC valid; zero blacklists; warmup cap on schedule.',
      items: [
        {
          id: 'dns',
          layer: 'domain',
          title: 'Domain Authentication (SPF/DKIM/DMARC)',
          status: 'green',
          headline: 'All DNS records verified',
        },
        {
          id: 'blacklist',
          layer: 'domain',
          title: 'Blacklist Health',
          status: 'green',
          headline: 'Clean across all major blacklists',
        },
      ],
      evaluatedAt: new Date().toISOString(),
      metrics: {
        cap: 2500,
        alreadySentToday: 120,
        remainingCap: 2380,
        usagePercent: 4.8,
        suppressionCount: 12,
        lastSuppressionSyncMinutesAgo: 15,
        blacklistsListed: 0,
        dnsValid: true,
        bounceRatePercent: 0.8,
      },
    }
  }

  // 1. Active running campaign count & auto-paused alerts
  const activeRunningCount = campaigns.filter((c) => c.status === 'running').length

  const autoPausedAlerts = campaigns
    .filter((c) => c.status === 'paused')
    .map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      totalLeads: c.totalLeads,
      sentCount: c.sentCount,
      bouncedCount: c.bouncedCount,
      createdAt: c.createdAt,
    }))

  // 2. Recent KPI calculations (sends, bounces, open rate)
  let totalSent = 0
  let totalBounces = 0

  if (sendStats.length > 0) {
    totalSent = sendStats.reduce((acc, r) => acc + (r.sent_count || 0), 0)
    totalBounces = sendStats.reduce((acc, r) => acc + (r.bounced_count || 0), 0)
  } else {
    totalSent = campaigns.reduce((acc, c) => acc + (c.sentCount || 0), 0)
    totalBounces = campaigns.reduce((acc, c) => acc + (c.bouncedCount || 0), 0)
  }

  const bounceRate =
    totalSent > 0 ? Number(((totalBounces / totalSent) * 100).toFixed(2)) : 0

  const trackedCampaigns = campaigns.filter((c) => c.throttling?.trackOpens)
  const trackedSent = trackedCampaigns.reduce((acc, c) => acc + (c.sentCount || 0), 0)
  const trackedOpened = trackedCampaigns.reduce((acc, c) => acc + (c.openedCount || 0), 0)
  const openRate =
    trackedSent > 0 ? Number(((trackedOpened / trackedSent) * 100).toFixed(1)) : null

  return NextResponse.json(
    {
      ok: true,
      role: auth.user.role,
      user: {
        id: auth.user.id,
        email: auth.user.email,
        role: auth.user.role,
      },
      readiness,
      activeRunningCount,
      autoPausedAlerts,
      kpis: {
        totalSent,
        totalBounces,
        bounceRate,
        openRate,
        windowDays: STATS_WINDOW_DAYS,
      },
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  )
}
