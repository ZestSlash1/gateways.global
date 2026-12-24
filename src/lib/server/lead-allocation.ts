import { allRows, inChunks } from '@/lib/postgrest'
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FleetMissionLeadRow, MissionStatus } from './fleet-mission-service'

/**
 * Which leads already belong to a Dot mission. One lead goes to one Dot: if
 * Dot 1 takes rows 1-500 of a list, the next Dot set up from the same list
 * gets 501-1000. Matched by email, not lead id, because older mission uploads
 * minted a second `leads` row for addresses that were already in the table.
 */

export interface LeadAllocation {
  email: string
  leadStatus: FleetMissionLeadRow['status']
  missionId: string
  missionTitle: string
  missionStatus: MissionStatus
  dotId: string
  dotName: string
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email || '').toLowerCase().trim()
}

/**
 * Whether an existing mission assignment keeps this lead from going to another Dot.
 */
export function blocksReuse(_allocation: Pick<LeadAllocation, 'leadStatus' | 'missionStatus'>): boolean {
  // Any assignment, whatever its status: a contact never hears from two Dots.
  // Deleting a mission (cascade) is how its leads go back to the pool.
  return true
}

type One<T> = T | T[] | null
const one = <T>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

interface AllocationRow {
  status: FleetMissionLeadRow['status']
  lead_email: string
  fleet_missions: One<{
    id: string
    title: string
    status: MissionStatus
    dot_id: string
    fleet_agents: One<{ display_name: string }>
  }>
}

/**
 * Emails (lowercased) that an existing mission assignment blocks, with the
 * Dot holding each. Throws on a query error so callers fail closed: a lead
 * check that silently returned "nothing allocated" would double-assign.
 */
export async function findAllocatedEmails(
  supabase: SupabaseClient,
  emails: string[]
): Promise<Map<string, LeadAllocation>> {
  const unique = Array.from(new Set(emails.map(normalizeEmail).filter(Boolean)))
  const allocated = new Map<string, LeadAllocation>()

  for (const chunk of inChunks(unique)) {
    const { data, error } = await allRows(supabase
      .from('fleet_mission_leads')
      .select('status, lead_email, fleet_missions!inner(id, title, status, dot_id, fleet_agents(display_name))')
      .in('lead_email', chunk))
    if (error) throw new Error(`Failed to check lead allocations: ${error.message}`)

    for (const row of (data ?? []) as unknown as AllocationRow[]) {
      const mission = one(row.fleet_missions)
      if (!row.lead_email || !mission) continue
      const allocation: LeadAllocation = {
        email: normalizeEmail(row.lead_email),
        leadStatus: row.status,
        missionId: mission.id,
        missionTitle: mission.title,
        missionStatus: mission.status,
        dotId: mission.dot_id,
        dotName: one(mission.fleet_agents)?.display_name || mission.dot_id,
      }
      if (!allocated.has(allocation.email) && blocksReuse(allocation)) {
        allocated.set(allocation.email, allocation)
      }
    }
  }

  return allocated
}
