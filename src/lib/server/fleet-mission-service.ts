import { allRows, inChunks, PAGE_SIZE } from '@/lib/postgrest'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import { interleaveLeads, type EspProvider } from './fleet-balancer'
import { findAllocatedEmails, normalizeEmail } from './lead-allocation'

// `leads.domain` is the workspace, not the address's domain (see leads-store.ts).
const LEADS_DOMAIN = 'gateways.global'
const LEADS_PAGE = PAGE_SIZE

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
  lead_email: string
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
 * Carves out leads no other Dot has from the central pool (oldest first),
 * balances them via ESP round-robin, and assigns them to the mission.
 */
export async function assignLeadsToMission(
  missionId: string,
  targetQuota: number
): Promise<{ assignedCount: number; skippedAllocated: number }> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    throw new Error('Supabase admin client unavailable')
  }

  // Gather up to 3x the quota so the ESP balancer has a mix to pick from.
  const wanted = targetQuota * 3
  const candidates: { id: string; email: string }[] = []
  const seen = new Set<string>()

  for (let from = 0; candidates.length < wanted; from += LEADS_PAGE) {
    const { data, error } = await supabase
      .from('leads')
      .select('id, email')
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + LEADS_PAGE - 1)
    if (error) throw new Error(`Failed to fetch leads pool: ${error.message}`)
    if (!data || data.length === 0) break

    const page = (data as { id: string; email: string }[])
      .map((l) => ({ id: l.id, email: normalizeEmail(l.email) }))
      .filter((l) => l.email && !seen.has(l.email) && seen.add(l.email))
    const allocated = await findAllocatedEmails(supabase, page.map((l) => l.email))
    candidates.push(...page.filter((l) => !allocated.has(l.email)))

    if (data.length < LEADS_PAGE) break
  }

  const balanced = interleaveLeads(candidates, targetQuota)
  if (balanced.length === 0) {
    return { assignedCount: 0, skippedAllocated: 0 }
  }

  await insertMissionLeads(supabase, missionId, balanced)
  return { assignedCount: balanced.length, skippedAllocated: 0 }
}

export interface RawUploadedLead {
  email: string
  firstName?: string
  lastName?: string
  company?: string
  jobTitle?: string
}

/**
 * Assigns directly uploaded and cleaned leads to a mission, skipping any
 * address another Dot already has, and interleaving the rest across ESPs.
 */
export async function assignUploadedLeadsToMission(
  missionId: string,
  rawLeads: RawUploadedLead[]
): Promise<{ assignedCount: number; skippedAllocated: number; assignedEmails: string[] }> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) {
    throw new Error('Supabase admin client unavailable')
  }

  const byEmail = new Map<string, RawUploadedLead>()
  for (const lead of rawLeads || []) {
    const email = normalizeEmail(lead?.email)
    if (email && !byEmail.has(email)) byEmail.set(email, lead)
  }
  if (byEmail.size === 0) {
    return { assignedCount: 0, skippedAllocated: 0, assignedEmails: [] }
  }

  // Authoritative check: the drawer already hid these, but it may be stale or
  // racing another launch.
  const allocated = await findAllocatedEmails(supabase, Array.from(byEmail.keys()))
  const fresh = Array.from(byEmail.entries()).filter(([email]) => !allocated.has(email))
  const skippedAllocated = byEmail.size - fresh.length
  if (fresh.length === 0) {
    return { assignedCount: 0, skippedAllocated, assignedEmails: [] }
  }

  // Reuse the row an address already has instead of forking it into a second
  // lead the allocation check (and suppression history) can't tie together.
  const leadIds = await findLeadIdsByEmail(supabase, fresh.map(([email]) => email))
  const newLeads = fresh
    .filter(([email]) => !leadIds.has(email))
    .map(([email, l]) => ({
      id: randomUUID(),
      domain: LEADS_DOMAIN,
      email,
      first_name: l.firstName || '',
      last_name: l.lastName || '',
      company: l.company || '',
      status: 'active',
      custom_fields: l.jobTitle ? { jobTitle: l.jobTitle } : {},
    }))

  for (let i = 0; i < newLeads.length; i += 500) {
    const chunk = newLeads.slice(i, i + 500)
    const { error } = await supabase.from('leads').insert(chunk)
    if (error) throw new Error(`Failed to save uploaded leads: ${error.message}`)
    for (const lead of chunk) leadIds.set(lead.email, lead.id)
  }

  const missionLeads = fresh.map(([email]) => ({ id: leadIds.get(email)!, email }))
  const balanced = interleaveLeads(missionLeads, missionLeads.length)
  await insertMissionLeads(supabase, missionId, balanced)

  return { assignedCount: balanced.length, skippedAllocated, assignedEmails: balanced.map((b) => b.lead.email) }
}

/** Existing lead id per email, preferring the workspace-domain row when an address has two. */
async function findLeadIdsByEmail(
  supabase: SupabaseClient,
  emails: string[]
): Promise<Map<string, string>> {
  const ids = new Map<string, string>()
  for (const batch of inChunks(emails)) {
    const { data, error } = await allRows(supabase
      .from('leads')
      .select('id, email, domain')
      .in('email', batch))
    if (error) throw new Error(`Failed to look up existing leads: ${error.message}`)
    for (const row of (data ?? []) as { id: string; email: string; domain: string }[]) {
      const email = normalizeEmail(row.email)
      if (!ids.has(email) || row.domain === LEADS_DOMAIN) ids.set(email, row.id)
    }
  }
  return ids
}

async function insertMissionLeads(
  supabase: SupabaseClient,
  missionId: string,
  balanced: { lead: { email: string }; espProvider: EspProvider; queueOrder: number }[]
): Promise<void> {
  const rows = balanced.map((b) => ({
    mission_id: missionId,
    lead_email: normalizeEmail(b.lead.email),
    esp_provider: b.espProvider,
    queue_order: b.queueOrder,
    status: 'pending',
  }))
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('fleet_mission_leads').insert(rows.slice(i, i + 500))
    if (error) throw new Error(`Failed to assign leads to mission: ${error.message}`)
  }
}
