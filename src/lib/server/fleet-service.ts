import { allRows } from '@/lib/postgrest'
import { getSupabaseAdminClient } from '@/lib/server/auth'

export interface FleetAgentRow {
  id: string
  dot_id: string
  mailbox_id: string
  display_name: string
  title: string | null
  signature_html: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface FleetAgentWithMailbox {
  id: string
  dotId: string
  mailboxId: string
  email: string
  domain?: string
  displayName: string
  title?: string
  signatureHtml?: string
  isActive: boolean
  sentToday: number
  dailyLimit: number
  warmupStage?: string
}

export interface DaytimeWindow {
  isDaytime: boolean
  currentHour: number
  startHour: number
  endHour: number
  timeZone: string
  secondsUntilWindowStart: number
}

export interface PacingInput {
  targetDailyVolume: number
  activeDotCount: number
  daylightHours?: number
  timeZone?: string
  startHour?: number
  endHour?: number
}

export interface PacingMetrics {
  emailsPerDotPerDay: number
  emailsPerDotPerHour: number
  averageIntervalSeconds: number
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
  daytimeWindow?: DaytimeWindow
}

/**
 * Calculates whether the current time in the given timezone falls within
 * the daylight outreach window (default: 08:00 - 18:00, 10 daylight hours).
 */
export function calculateDaytimeWindow(
  options: {
    timeZone?: string
    startHour?: number
    endHour?: number
    now?: Date
  } = {}
): DaytimeWindow {
  const {
    timeZone = 'America/New_York',
    startHour = 8,
    endHour = 18,
    now = new Date(),
  } = options

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    })
    const parts = formatter.formatToParts(now)
    const hourPart = parts.find((p) => p.type === 'hour')?.value
    const minutePart = parts.find((p) => p.type === 'minute')?.value
    const secondPart = parts.find((p) => p.type === 'second')?.value

    const h = hourPart ? parseInt(hourPart, 10) : 12
    const m = minutePart ? parseInt(minutePart, 10) : 0
    const s = secondPart ? parseInt(secondPart, 10) : 0

    const isDaytime = h >= startHour && h < endHour

    let secondsUntilWindowStart = 0
    if (!isDaytime) {
      if (h < startHour) {
        const hoursLeft = startHour - h - 1
        const minutesLeft = 59 - m
        const secondsLeft = 60 - s
        secondsUntilWindowStart = Math.max(0, hoursLeft * 3600 + minutesLeft * 60 + secondsLeft)
      } else {
        const hoursLeftToday = 23 - h
        const minutesLeft = 59 - m
        const secondsLeft = 60 - s
        const secondsUntilMidnight = hoursLeftToday * 3600 + minutesLeft * 60 + secondsLeft
        secondsUntilWindowStart = secondsUntilMidnight + startHour * 3600
      }
    }

    return {
      isDaytime,
      currentHour: h,
      startHour,
      endHour,
      timeZone,
      secondsUntilWindowStart,
    }
  } catch {
    return {
      isDaytime: true,
      currentHour: 12,
      startHour,
      endHour,
      timeZone: 'UTC',
      secondsUntilWindowStart: 0,
    }
  }
}

/**
 * Returns a randomized delay within ±25% of averageIntervalSeconds,
 * constrained between minDelaySeconds and maxDelaySeconds.
 */
export function getRandomJitterDelay(pacing: PacingMetrics): number {
  const range = pacing.maxDelaySeconds - pacing.minDelaySeconds
  if (range <= 0) return pacing.minDelaySeconds
  return Math.floor(pacing.minDelaySeconds + Math.random() * (range + 1))
}

/**
 * Calculates smooth, jittered delay pacing for the fleet to deliver
 * targetDailyVolume across activeDotCount over daylight hours.
 * Supports prospect timezone daytime windows.
 */
export function calculatePacedDelays(input: PacingInput, now: Date = new Date()): PacingMetrics {
  const { targetDailyVolume, activeDotCount, daylightHours = 10, timeZone, startHour, endHour } = input

  const daytimeWindow = timeZone
    ? calculateDaytimeWindow({
        timeZone,
        startHour: startHour ?? 8,
        endHour: endHour ?? (startHour ? startHour + daylightHours : 18),
        now,
      })
    : undefined

  if (targetDailyVolume <= 0 || activeDotCount <= 0 || daylightHours <= 0) {
    return {
      emailsPerDotPerDay: 0,
      emailsPerDotPerHour: 0,
      averageIntervalSeconds: 60,
      minDelaySeconds: 45,
      maxDelaySeconds: 90,
      maxPerHour: 0,
      daytimeWindow,
    }
  }

  const emailsPerDotPerDay = Math.ceil(targetDailyVolume / activeDotCount)
  const emailsPerDotPerHour = Math.max(1, Math.ceil(emailsPerDotPerDay / daylightHours))
  const averageIntervalSeconds = Math.max(30, Math.floor(3600 / emailsPerDotPerHour))

  // Add ±25% jitter around the average spacing
  const minDelaySeconds = Math.max(20, Math.floor(averageIntervalSeconds * 0.75))
  const maxDelaySeconds = Math.floor(averageIntervalSeconds * 1.25)

  return {
    emailsPerDotPerDay,
    emailsPerDotPerHour,
    averageIntervalSeconds,
    minDelaySeconds,
    maxDelaySeconds,
    maxPerHour: emailsPerDotPerHour,
    daytimeWindow,
  }
}

/**
 * Generates email merge variables for the assigned Dot persona.
 */
export function formatPersonaVariables(agent: FleetAgentWithMailbox): Record<string, string> {
  const name = agent.displayName || agent.email.split('@')[0]
  const title = agent.title || 'Outreach Specialist'
  const signature = agent.signatureHtml || `<p>Best regards,<br><b>${name}</b><br>${title}</p>`

  return {
    sender_name: name,
    sender_title: title,
    sender_email: agent.email,
    sender_signature: signature,
  }
}

/**
 * Filters the fleet pool for Dots that are active and have remaining
 * capacity under their daily warmup cap today.
 */
export function filterActiveFleetPool(agents: FleetAgentWithMailbox[]): FleetAgentWithMailbox[] {
  return agents.filter((agent) => {
    if (!agent.isActive) return false
    const remaining = (agent.dailyLimit || 20) - (agent.sentToday || 0)
    return remaining > 0
  })
}

/**
 * Fetches all fleet agents joined with their assigned mailbox info from Supabase.
 */
export async function listFleetAgents(): Promise<FleetAgentWithMailbox[]> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) return []

  try {
    const { data: fleetRows, error: fleetErr } = await allRows(supabase
      .from('fleet_agents')
      .select('*')
      .order('created_at', { ascending: true }))

    if (fleetErr) {
      throw new Error('Could not load agents: ' + fleetErr.message)
    }

    const { data: mailboxRows, error: mailboxError } = await allRows(supabase
      .from('mailboxes')
      .select('id, email, domain, sent_today, daily_limit, warmup_stage'))

    if (mailboxError) throw mailboxError
    const mailboxMap = new Map((mailboxRows || []).map((m: any) => [m.id, m]))

    return (fleetRows || []).map((row: any) => {
      const mb = mailboxMap.get(row.mailbox_id) || {}
      return {
        id: row.id,
        dotId: row.dot_id,
        mailboxId: row.mailbox_id,
        email: mb.email || 'unassigned@domain.com',
        domain: mb.domain,
        displayName: row.display_name,
        title: row.title || undefined,
        signatureHtml: row.signature_html || undefined,
        isActive: row.is_active,
        sentToday: mb.sent_today || 0,
        dailyLimit: mb.daily_limit || 20,
        warmupStage: mb.warmup_stage,
      }
    })
  } catch (err) {
    console.error('[fleet-service] Unexpected error in listFleetAgents:', err)
    throw err
  }
}

/**
 * Bulk-syncs Mailcow mailboxes to fleet Dots.
 * Auto-links unmapped mailboxes to new Dot personas.
 */
export async function syncFleetWithMailboxes(options: { defaultTitle?: string } = {}): Promise<{
  created: number
  existing: number
  total: number
}> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) return { created: 0, existing: 0, total: 0 }

  const defaultTitle = options.defaultTitle || 'Business Development Representative'

  // Fetch existing mailboxes
  const { data: mailboxes, error: mbErr } = await allRows(supabase
    .from('mailboxes')
    .select('id, email, domain'))

  if (mbErr) throw mbErr

  // Fetch existing fleet mappings
  const { data: fleetRows, error: mappingError } = await allRows(supabase
    .from('fleet_agents')
    .select('mailbox_id'))

  if (mappingError) throw mappingError
  const mappedMailboxIds = new Set((fleetRows || []).map((f: any) => f.mailbox_id))
  const unmapped = mailboxes.filter((m: any) => !mappedMailboxIds.has(m.id))

  let createdCount = 0

  for (const mb of unmapped) {
    const userPart = (mb.email || '').split('@')[0] || 'agent'
    // Capitalize first letters of name, e.g. "sarah.j" -> "Sarah J"
    const displayName = userPart
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c: string) => c.toUpperCase())

    const dotId = `dot-${userPart.toLowerCase().replace(/[^a-z0-9]/g, '-')}`

    const { error: insertErr } = await supabase.from('fleet_agents').insert({
      dot_id: dotId,
      mailbox_id: mb.id,
      display_name: displayName,
      title: defaultTitle,
      signature_html: `<p>Best regards,<br><b>${displayName}</b><br>${defaultTitle}</p>`,
      is_active: true,
    })

    if (!insertErr) {
      createdCount++
      // Ensure mailbox_warmup is also populated for new fleet agents
      if (mb.email) {
        try {
          await supabase.from('mailbox_warmup').upsert({
            mailbox: mb.email.toLowerCase(),
            started_at: new Date().toISOString(),
            ramp_day: 1,
            daily_cap: 5,
            target_cap: 30,
            sent_today: 0,
            bounces_today: 0,
            complaints_today: 0,
            bounces_yesterday: 0,
            complaints_yesterday: 0,
            sent_yesterday: 0,
            consecutive_clean_days: 0,
            last_sent_date: new Date().toISOString().slice(0, 10),
            updated_at: new Date().toISOString(),
          }, { onConflict: 'mailbox' })
        } catch {
          // Ignore warmup upsert errors
        }
      }

    }
  }

  return {
    created: createdCount,
    existing: mappedMailboxIds.size,
    total: mailboxes.length,
  }
}

/**
 * Toggles a fleet Dot between active and paused.
 */
export async function toggleFleetAgent(idOrDotId: string, isActive: boolean): Promise<boolean> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) return false

  const query = idOrDotId.includes('-') && idOrDotId.length === 36
    ? supabase.from('fleet_agents').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', idOrDotId)
    : supabase.from('fleet_agents').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('dot_id', idOrDotId)

  const { error } = await query
  return !error
}

/**
 * Returns active fleet agents ready for sending today.
 */
export async function getFleetSendingPool(): Promise<FleetAgentWithMailbox[]> {
  const allAgents = await listFleetAgents()
  return filterActiveFleetPool(allAgents)
}

const personaCache = new Map<string, { vars: Record<string, string>; expiresAt: number }>()

/**
 * Returns persona merge variables for a given sending mailbox email.
 * Includes sender_name, sender_title, sender_email, sender_signature,
 * agent_name, agent_title, and agent_signature.
 */
export async function getPersonaForMailbox(email: string): Promise<Record<string, string>> {
  const normalized = email.trim().toLowerCase()
  const cached = personaCache.get(normalized)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.vars
  }

  const userPart = (normalized.split('@')[0] || 'agent')
    .replace(/[._-]/g, ' ')
    .replace(/\b\w/g, (c: string) => c.toUpperCase())

  let name = userPart
  let title = 'Outreach Specialist'
  let signature = `<p>Best regards,<br><b>${name}</b><br>${title}</p>`

  const supabase = getSupabaseAdminClient()
  if (supabase) {
    try {
      const { data: mailbox } = await supabase
        .from('mailboxes')
        .select('id')
        .eq('email', normalized)
        .maybeSingle()

      if (mailbox?.id) {
        const { data: fleetAgent } = await supabase
          .from('fleet_agents')
          .select('display_name, title, signature_html')
          .eq('mailbox_id', mailbox.id)
          .maybeSingle()

        if (fleetAgent) {
          if (fleetAgent.display_name) name = fleetAgent.display_name
          if (fleetAgent.title) title = fleetAgent.title
          if (fleetAgent.signature_html) signature = fleetAgent.signature_html
        }
      }
    } catch (err) {
      console.warn(`[fleet-service] Persona lookup warning for ${normalized}:`, err)
    }
  }

  const vars: Record<string, string> = {
    sender_name: name,
    sender_title: title,
    sender_email: normalized,
    sender_signature: signature,
    agent_name: name,
    agent_title: title,
    agent_signature: signature,
  }

  personaCache.set(normalized, {
    vars,
    expiresAt: Date.now() + 5 * 60 * 1000, // 5 min cache
  })

  return vars
}

export interface ReputationThrottleResult {
  mailboxEmail: string
  action: 'downscaled' | 'rested' | 'no_op'
  oldLimit?: number
  newLimit?: number
  isActive?: boolean
  reason: string
}

/**
 * Automatically throttles a fleet Dot persona / mailbox when a hard bounce
 * or spam complaint is detected.
 * - Complaint: Immediately marks Dot persona and mailbox resting (`is_active: false`).
 * - Hard bounce: Downscales daily limit by 50% (floor 5). If limit reaches floor, marks resting.
 */
export async function throttleFleetAgentReputation(
  mailboxEmail: string,
  kind: 'hard_bounce' | 'complaint' | 'bounce',
  options: {
    downscalePercentage?: number
    autoRestOnComplaint?: boolean
    client?: any
  } = {}
): Promise<ReputationThrottleResult> {
  const normalized = mailboxEmail.trim().toLowerCase()
  const supabase = options.client || getSupabaseAdminClient()
  const downscalePct = options.downscalePercentage ?? 0.5
  const autoRest = options.autoRestOnComplaint ?? true

  if (!supabase) {
    return {
      mailboxEmail: normalized,
      action: 'no_op',
      reason: 'Database client unavailable',
    }
  }

  try {
    const { data: mailbox, error: mbErr } = await supabase
      .from('mailboxes')
      .select('id, email, daily_limit, status')
      .eq('email', normalized)
      .maybeSingle()

    if (mbErr || !mailbox) {
      return {
        mailboxEmail: normalized,
        action: 'no_op',
        reason: `Mailbox not found: ${mbErr?.message || 'no row'}`,
      }
    }

    const oldLimit = mailbox.daily_limit || 20

    if (kind === 'complaint' && autoRest) {
      await supabase
        .from('mailboxes')
        .update({ status: 'paused', updated_at: new Date().toISOString() })
        .eq('id', mailbox.id)

      await supabase
        .from('fleet_agents')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('mailbox_id', mailbox.id)

      const reason = `Spam complaint detected for ${normalized}. Mailbox and Dot persona set to resting.`
      await supabase.from('audit_log').insert({
        actor: 'reputation_guard',
        action: 'fleet_agent_rested',
        detail: { mailbox: normalized, reason, kind },
      })

      return {
        mailboxEmail: normalized,
        action: 'rested',
        oldLimit,
        newLimit: oldLimit,
        isActive: false,
        reason,
      }
    }

    const newLimit = Math.max(5, Math.floor(oldLimit * downscalePct))
    const shouldRest = newLimit <= 5 && oldLimit <= 10

    await supabase
      .from('mailboxes')
      .update({
        daily_limit: newLimit,
        status: shouldRest ? 'paused' : mailbox.status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', mailbox.id)

    if (shouldRest) {
      await supabase
        .from('fleet_agents')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('mailbox_id', mailbox.id)
    }

    const action = shouldRest ? 'rested' : 'downscaled'
    const reason = shouldRest
      ? `Repeated bounce threshold reached for ${normalized}; daily limit reached floor (${newLimit}). Dot persona marked resting.`
      : `Hard bounce detected for ${normalized}; daily sending cap downscaled by 50% (${oldLimit} -> ${newLimit}).`

    await supabase.from('audit_log').insert({
      actor: 'reputation_guard',
      action: shouldRest ? 'fleet_agent_rested' : 'fleet_agent_downscaled',
      detail: { mailbox: normalized, oldLimit, newLimit, reason, kind },
    })

    return {
      mailboxEmail: normalized,
      action,
      oldLimit,
      newLimit,
      isActive: !shouldRest,
      reason,
    }
  } catch (err) {
    return {
      mailboxEmail: normalized,
      action: 'no_op',
      reason: err instanceof Error ? err.message : String(err),
    }
  }
}
