import { supabase, fetchCampaigns, fetchSendStats, fetchMailboxes } from './supabase'

export interface RampCapResult {
  cap: number
  rampDay: number
}

export interface CheckSendAllowedResult {
  allowed: number
  blocked: number
  reason?: string
}

// Graduated ramp schedule table (fallback / benchmark)
export const GRADUATED_RAMP_SCHEDULE: Record<number, number> = {
  1: 500,
  2: 1000,
  3: 1800,
  4: 2500,
  5: 3500,
  6: 5000,
  7: 6500,
  8: 8000,
  9: 10000,
  10: 12000,
  11: 14000,
  12: 16000,
  13: 18000,
  14: 20000,
}

/**
 * Single source of truth for today's ramp cap for a domain.
 * Reads campaigns ramp_day + daily_target from Supabase if configured (or fallback calculation if offline/unconfigured).
 * Never trust client input for this. Ensure cap > 0.
 */
export async function getTodaysCap(domain: string): Promise<RampCapResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('campaigns')
        .select('ramp_day, daily_target, status')
        .eq('domain', normalizedDomain)
        .in('status', ['running', 'paused', 'draft'])
        .order('created_at', { ascending: false })
        .limit(1)

      if (!error && data && data.length > 0) {
        const row = data[0] as { ramp_day?: number | null; daily_target?: number | null }
        const rampDay = Math.max(1, row.ramp_day ?? 1)
        let cap = row.daily_target ?? GRADUATED_RAMP_SCHEDULE[rampDay] ?? (rampDay * 500)
        if (cap <= 0) cap = 50 // Minimum safe fallback
        return { cap, rampDay }
      }
    } catch (err) {
      console.error('[ramp-guard] Error fetching cap from Supabase campaigns:', err)
    }
  }

  // Fallback: check campaigns via fetchCampaigns
  const campaigns = await fetchCampaigns(normalizedDomain)
  const activeCampaign = campaigns.find((c) => c.status === 'running') || campaigns[0]

  // Default ramp day 4 if active campaign exists, or 1
  const rampDay = activeCampaign ? 4 : 1
  const cap = GRADUATED_RAMP_SCHEDULE[rampDay] || 2500

  return {
    cap: Math.max(cap, 50),
    rampDay,
  }
}

/**
 * Checks whether requested email send count is permitted under today's remaining cap.
 * Computes remainingCap = Math.max(0, cap - alreadySentToday).
 * Returns { allowed, blocked, reason }.
 */
export async function checkSendAllowed(
  domain: string,
  requestedCount: number
): Promise<CheckSendAllowedResult> {
  const normalizedDomain = (domain || 'gateways.global').toLowerCase().trim()
  const safeRequested = Math.max(0, Math.floor(requestedCount || 0))

  const { cap, rampDay } = await getTodaysCap(normalizedDomain)

  // Compute already dispatched count today
  let alreadySentToday = 0

  if (supabase) {
    try {
      const todayIso = new Date().toISOString().slice(0, 10)
      const { data, error } = await supabase
        .from('send_stats')
        .select('sent_count')
        .eq('domain', normalizedDomain)
        .gte('created_at', `${todayIso}T00:00:00.000Z`)

      if (!error && data) {
        alreadySentToday = data.reduce((sum, row: any) => sum + (row.sent_count || 0), 0)
      }
    } catch (err) {
      console.error('[ramp-guard] Error computing sent today from send_stats:', err)
    }
  } else {
    // Offline / fallback calculation:
    // Check mailboxes for domain (if any configured/returned)
    const mailboxes = await fetchMailboxes(normalizedDomain)
    if (mailboxes && mailboxes.length > 0) {
      alreadySentToday = mailboxes.reduce((sum, m) => sum + (m.sent_today || 0), 0)
    } else {
      // Check if send_stats has today's record
      const todayIso = new Date().toISOString().slice(0, 10)
      const stats = await fetchSendStats(normalizedDomain)
      const todayStat = stats.find((s) => s.created_at && s.created_at.startsWith(todayIso))
      if (todayStat) {
        alreadySentToday = todayStat.sent_count || 0
      } else {
        // In fallback mode where active campaign is running on gateways.global,
        // use active campaign sentCount or 0 for fresh domains
        const campaigns = await fetchCampaigns(normalizedDomain)
        const active = campaigns.find((c) => c.status === 'running')
        if (active && active.domain === normalizedDomain) {
          alreadySentToday = active.sentCount || 0
        } else {
          alreadySentToday = 0
        }
      }
    }
  }

  const remainingCap = Math.max(0, cap - alreadySentToday)
  const allowed = Math.min(safeRequested, remainingCap)
  const blocked = Math.max(0, safeRequested - allowed)

  let reason: string | undefined
  if (blocked > 0) {
    if (remainingCap === 0) {
      reason = `Today's ramp cap of ${cap} for ${normalizedDomain} (Day ${rampDay}) is completely exhausted (dispatched: ${alreadySentToday}).`
    } else {
      reason = `Requested ${safeRequested} exceeds today's remaining cap of ${remainingCap} (daily cap ${cap}, already sent ${alreadySentToday}).`
    }
  }

  return {
    allowed,
    blocked,
    reason,
  }
}
