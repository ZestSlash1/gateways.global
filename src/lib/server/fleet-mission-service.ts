import { getSupabaseAdminClient } from '@/lib/server/auth'
import { interleaveLeads, type EspProvider } from './fleet-balancer'

export type MissionStatus = 'draft' | 'running' | 'auditing' | 'completed' | 'paused'

export interface FleetMissionRow {
  id: string
  dot_id: string
  title: string
  subject: string
  body_html: string
  ai_prompt: string | null
  ai_fallback_text: string | null
  target_lead_count: number
  sent_count: number
  bounced_count: number
  complaint_count: number
  status: MissionStatus
  audit_started_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface FleetMissionLeadRow {
  id: string
  mission_id: string
  lead_id: string
  esp_provider: EspProvider
  queue_order: number
  status: 'pending' | 'sent' | 'bounced' | 'failed'
  sent_at: string | null
  error_message: string | null
}

export interface MissionMetrics {
  sent: number
  delivered: number
  bounced: number
  complaints: number
  deliverabilityRate: number
  bounceRate: number
  complaintRate: number
  estimatedInboxing: number
}

/**
 * Calculates deliverability, bounce rate, complaint rate, and estimated inboxing score.
 */
export function calculateMissionMetrics(
  sent: number,
  bounced: number,
  complaints: number
): MissionMetrics {
  if (sent <= 0) {
    return {
      sent: 0,
      delivered: 0,
      bounced: 0,
      complaints: 0,
      deliverabilityRate: 100,
      bounceRate: 0,
      complaintRate: 0,
      estimatedInboxing: 100,
    }
  }

  const delivered = Math.max(0, sent - bounced)
  const deliverabilityRate = Number(((delivered / sent) * 100).toFixed(1))
  const bounceRate = Number(((bounced / sent) * 100).toFixed(1))
  const complaintRate = Number(((complaints / sent) * 100).toFixed(2))

  // Inboxing estimation penalized by bounces (2x) and complaints (10x)
  const rawScore = 100 - bounceRate * 2 - complaintRate * 10
  const estimatedInboxing = Math.max(0, Math.min(100, Math.round(rawScore)))

  return {
    sent,
    delivered,
    bounced,
    complaints,
    deliverabilityRate,
    bounceRate,
    complaintRate,
    estimatedInboxing,
  }
}

/**
 * Checks whether the post-send cooldown window (default: 15 minutes) has elapsed.
 */
export function isAuditWindowElapsed(
  auditStartedAt: string | Date | null | undefined,
  cooldownMinutes: number = 15,
  now: Date = new Date()
): boolean {
  if (!auditStartedAt) return false

  const started = auditStartedAt instanceof Date ? auditStartedAt : new Date(auditStartedAt)
  if (isNaN(started.getTime())) return false

  const diffMs = now.getTime() - started.getTime()
  return diffMs >= cooldownMinutes * 60 * 1000
}

/**
 * Determines whether updating a mission progresses it into the auditing state.
 */
export function determineMissionTransition(
  mission: { sent_count: number; target_lead_count: number; status: MissionStatus },
  event: 'sent' | 'bounced' | 'complaint'
): { newStatus: MissionStatus; shouldStartAudit: boolean } {
  if (mission.status !== 'running') {
    return { newStatus: mission.status, shouldStartAudit: false }
  }

  const nextSentCount = event === 'sent' ? mission.sent_count + 1 : mission.sent_count
  if (nextSentCount >= mission.target_lead_count) {
    return { newStatus: 'auditing', shouldStartAudit: true }
  }

  return { newStatus: 'running', shouldStartAudit: false }
}

/**
 * Queries the active or most recent mission for a specific Dot persona.
 */
export async function getActiveMissionForDot(dotId: string): Promise<FleetMissionRow | null> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('fleet_missions')
    .select('*')
    .eq('dot_id', dotId)
    .in('status', ['running', 'auditing', 'draft'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null
  return data as FleetMissionRow
}

/**
 * Carves out available leads from the central pool, balances them via ESP round-robin,
 * and assigns them exclusively to the mission.
 */
export async function assignLeadsToMission(
  missionId: string,
  targetQuota: number
): Promise<{ assignedCount: number }> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    throw new Error('Supabase admin client unavailable')
  }

  // 1. Fetch unassigned leads from leads table
  // Filter out any lead already assigned in fleet_mission_leads or marked inactive/bounced
  const { data: assignedLeadIds } = await supabase
    .from('fleet_mission_leads')
    .select('lead_id')

  const excludedIds = new Set((assignedLeadIds || []).map((row: { lead_id: string }) => row.lead_id))

  const { data: candidates, error: fetchErr } = await supabase
    .from('leads')
    .select('id, email, first_name, last_name, company, status, custom_fields')
    .eq('status', 'active')
    .limit(targetQuota * 3) // Fetch ample candidates to ensure variety

  if (fetchErr || !candidates) {
    throw new Error(`Failed to fetch leads pool: ${fetchErr?.message}`)
  }

  const freshLeads = candidates.filter((c: { id: string }) => !excludedIds.has(c.id))
  const balanced = interleaveLeads(freshLeads, targetQuota)

  if (balanced.length === 0) {
    return { assignedCount: 0 }
  }

  const insertRows = balanced.map((b) => ({
    mission_id: missionId,
    lead_id: b.lead.id,
    esp_provider: b.espProvider,
    queue_order: b.queueOrder,
    status: 'pending',
  }))

  const { error: insertErr } = await supabase
    .from('fleet_mission_leads')
    .insert(insertRows)

  if (insertErr) {
    throw new Error(`Failed to assign leads to mission: ${insertErr.message}`)
  }

  return { assignedCount: insertRows.length }
}

export interface RawUploadedLead {
  email: string
  firstName?: string
  lastName?: string
  company?: string
  jobTitle?: string
}

/**
 * Assigns directly uploaded and cleaned leads to a mission, upserting them
 * into the master leads table and interleaving them across ESPs.
 */
export async function assignUploadedLeadsToMission(
  missionId: string,
  rawLeads: RawUploadedLead[]
): Promise<{ assignedCount: number }> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    throw new Error('Supabase admin client unavailable')
  }

  if (!rawLeads || rawLeads.length === 0) {
    return { assignedCount: 0 }
  }

  // Normalize and prepare leads
  const leadsToUpsert = rawLeads.map((l, idx) => {
    const domain = l.email.split('@')[1]?.toLowerCase().trim() || 'gateways.global'
    const id = `lead-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`
    return {
      id,
      domain,
      email: l.email.toLowerCase().trim(),
      first_name: l.firstName || '',
      last_name: l.lastName || '',
      company: l.company || '',
      status: 'active',
      custom_fields: l.jobTitle ? { jobTitle: l.jobTitle } : {},
    }
  })

  // Upsert leads in batches of 500
  for (let i = 0; i < leadsToUpsert.length; i += 500) {
    const chunk = leadsToUpsert.slice(i, i + 500)
    const { error: upsertErr } = await supabase.from('leads').upsert(chunk, { onConflict: 'id' })
    if (upsertErr) {
      console.warn('[fleet-missions] Warning upserting leads chunk:', upsertErr)
    }
  }

  // Interleave leads across ESP providers for balance
  const balanced = interleaveLeads(leadsToUpsert, leadsToUpsert.length)

  // Insert into fleet_mission_leads
  const insertRows = balanced.map((b) => ({
    mission_id: missionId,
    lead_id: b.lead.id,
    esp_provider: b.espProvider,
    queue_order: b.queueOrder,
    status: 'pending',
  }))

  for (let i = 0; i < insertRows.length; i += 500) {
    const chunk = insertRows.slice(i, i + 500)
    const { error: insertErr } = await supabase.from('fleet_mission_leads').insert(chunk)
    if (insertErr) {
      throw new Error(`Failed to assign uploaded leads: ${insertErr.message}`)
    }
  }

  return { assignedCount: insertRows.length }
}
