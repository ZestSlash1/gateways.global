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

export interface PacingInput {
  targetDailyVolume: number
  activeDotCount: number
  daylightHours?: number
}

export interface PacingMetrics {
  emailsPerDotPerDay: number
  emailsPerDotPerHour: number
  averageIntervalSeconds: number
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
}

/**
 * Calculates smooth, jittered delay pacing for the fleet to deliver
 * targetDailyVolume across activeDotCount over daylight hours.
 */
export function calculatePacedDelays(input: PacingInput): PacingMetrics {
  const { targetDailyVolume, activeDotCount, daylightHours = 10 } = input

  if (targetDailyVolume <= 0 || activeDotCount <= 0 || daylightHours <= 0) {
    return {
      emailsPerDotPerDay: 0,
      emailsPerDotPerHour: 0,
      averageIntervalSeconds: 60,
      minDelaySeconds: 45,
      maxDelaySeconds: 90,
      maxPerHour: 0,
    }
  }

  const emailsPerDotPerDay = Math.ceil(targetDailyVolume / activeDotCount)
  const emailsPerDotPerHour = Math.max(1, Math.ceil(emailsPerDotPerDay / daylightHours))
  const averageIntervalSeconds = Math.max(30, Math.floor(3600 / emailsPerDotPerHour))

  // Add 25% jitter around the average spacing
  const minDelaySeconds = Math.max(20, Math.floor(averageIntervalSeconds * 0.75))
  const maxDelaySeconds = Math.floor(averageIntervalSeconds * 1.25)

  return {
    emailsPerDotPerDay,
    emailsPerDotPerHour,
    averageIntervalSeconds,
    minDelaySeconds,
    maxDelaySeconds,
    maxPerHour: emailsPerDotPerHour,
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
    const { data: fleetRows, error: fleetErr } = await supabase
      .from('fleet_agents')
      .select('*')
      .order('created_at', { ascending: true })

    if (fleetErr) {
      console.warn('[fleet-service] Error fetching fleet_agents:', fleetErr)
      return []
    }

    const { data: mailboxRows } = await supabase
      .from('mailboxes')
      .select('id, email, domain, sent_today, daily_limit, warmup_stage')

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
    return []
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
  const { data: mailboxes, error: mbErr } = await supabase
    .from('mailboxes')
    .select('id, email, domain')

  if (mbErr || !mailboxes) {
    return { created: 0, existing: 0, total: 0 }
  }

  // Fetch existing fleet mappings
  const { data: fleetRows } = await supabase
    .from('fleet_agents')
    .select('mailbox_id')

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
