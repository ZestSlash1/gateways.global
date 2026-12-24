import { allRows } from '@/lib/postgrest'
import 'server-only'

import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import { checkMemoryRateLimit } from '@/app/api/_lib/rate-limit'

/**
 * OpenDots <-> Conduit bridge (/api/webhooks/agent-bridge/*, which the
 * middleware allowlists like other machine webhooks).
 *
 * Dots authenticate with CONDUIT_AGENT_BRIDGE_TOKEN and may only read a
 * summary of Conduit state or insert *pending* proposals. An operator decides
 * each proposal in /agents; only then does executeAgentAction() run it. The
 * action allowlist below never includes sending, resuming or deleting.
 */

export const PROPOSAL_TTL_MS = 72 * 60 * 60 * 1000

// Kept local (not in contracts.ts RATE_LIMIT_CONFIGS) so this feature ships
// without editing existing server files. Per-process memory, like the
// existing limiter's fallback when Upstash is not configured.
export const AGENT_RATE_LIMITS = {
  turn: { limit: 6, windowSeconds: 60 },
  proposal: { limit: 20, windowSeconds: 3600 },
  // Admin edits on /agents (Dots, Spaces, schedules, settings, preferences).
  config: { limit: 30, windowSeconds: 60 },
} as const

/** Returns a 429 Response when over the limit, otherwise null. */
export function agentRateLimit(kind: keyof typeof AGENT_RATE_LIMITS, identifier: string): Response | null {
  const { limit, windowSeconds } = AGENT_RATE_LIMITS[kind]
  const result = checkMemoryRateLimit(`agent_${kind}:${identifier}`, limit, windowSeconds)
  if (result.allowed) return null
  return Response.json(
    { error: 'Rate limit exceeded', code: 'RATE_LIMIT_EXCEEDED', limit, retryAfterSeconds: result.resetSeconds },
    { status: 429, headers: { 'Retry-After': String(result.resetSeconds) } }
  )
}
const MIN_TOKEN_LENGTH = 24

// Keep in sync with services/opendots-overlay/src/server/conduit-tools.ts.
export const agentActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('campaign_pause'),
    campaignId: z.string().uuid(),
  }).strict(),
  z.object({
    type: z.literal('suppression_add'),
    email: z.string().email().max(320),
    domain: z.string().min(3).max(253).optional(),
    reason: z.enum(['manual', 'complaint', 'unsubscribe']),
  }).strict(),
  z.object({
    type: z.literal('recommendation'),
    title: z.string().min(3).max(200),
    detail: z.string().min(3).max(4000),
  }).strict(),
])

export type AgentAction = z.infer<typeof agentActionSchema>

export const proposalInputSchema = z.object({
  dotId: z.string().min(1).max(200),
  dotName: z.string().min(1).max(200),
  threadId: z.string().max(200).optional(),
  action: agentActionSchema,
  rationale: z.string().min(10).max(2000),
}).strict()

export type ProposalInput = z.infer<typeof proposalInputSchema>

export type ProposalStatus = 'pending' | 'executing' | 'executed' | 'rejected' | 'failed' | 'expired'

export interface AgentProposal {
  id: string
  dot_id: string
  dot_name: string
  thread_id: string | null
  action_type: AgentAction['type']
  payload: AgentAction
  rationale: string
  status: ProposalStatus
  decided_by: string | null
  decided_at: string | null
  result: Record<string, unknown> | null
  created_at: string
}

/**
 * Constant-time check of `Authorization: Bearer <CONDUIT_AGENT_BRIDGE_TOKEN>`.
 * Fails closed when the token is unset or too short.
 */
export function verifyBridgeToken(req: Request): boolean {
  const expected = process.env.CONDUIT_AGENT_BRIDGE_TOKEN?.trim()
  if (!expected || expected.length < MIN_TOKEN_LENGTH) return false
  const header = req.headers.get('authorization') ?? ''
  if (!header.toLowerCase().startsWith('bearer ')) return false
  const supplied = Buffer.from(header.slice(7).trim())
  const wanted = Buffer.from(expected)
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted)
}

export function isProposalExpired(createdAt: string, now = Date.now()): boolean {
  const created = Date.parse(createdAt)
  return Number.isNaN(created) || now - created > PROPOSAL_TTL_MS
}

function requireClient(client?: SupabaseClient | null): SupabaseClient {
  const resolved = client ?? getSupabaseAdminClient()
  if (!resolved) {
    throw new BridgeUnavailableError()
  }
  return resolved
}

export class BridgeUnavailableError extends Error {
  constructor() {
    super('Supabase service role is not configured; the agent bridge is unavailable.')
  }
}

async function writeAudit(
  client: SupabaseClient,
  actor: string,
  action: string,
  detail: Record<string, unknown>,
  campaignId?: string
): Promise<void> {
  const { error } = await client.from('audit_log').insert({
    actor,
    action,
    campaign_id: campaignId ?? null,
    detail,
  })
  if (error) {
    console.warn(`[agent-bridge] Non-fatal: audit_log write failed for ${action}:`, error)
  }
}

function campaignIdOf(action: AgentAction): string | undefined {
  return action.type === 'campaign_pause' ? action.campaignId : undefined
}

export async function createProposal(
  input: ProposalInput,
  client?: SupabaseClient | null
): Promise<AgentProposal> {
  const db = requireClient(client)
  const { data, error } = await db
    .from('agent_action_proposals')
    .insert({
      dot_id: input.dotId,
      dot_name: input.dotName,
      thread_id: input.threadId ?? null,
      action_type: input.action.type,
      payload: input.action,
      rationale: input.rationale,
    })
    .select()
    .single()
  if (error || !data) {
    throw new Error(`Could not record proposal: ${error?.message ?? 'no row returned'}`)
  }
  const proposal = data as AgentProposal
  await writeAudit(
    db,
    `agent:${input.dotName}`,
    'agent_proposal_created',
    { proposal_id: proposal.id, dot_id: input.dotId, action_type: input.action.type },
    campaignIdOf(input.action)
  )
  return proposal
}

export async function listProposals(
  options: { dotId?: string; status?: ProposalStatus; limit?: number } = {},
  client?: SupabaseClient | null
): Promise<AgentProposal[]> {
  const db = requireClient(client)
  let query = db
    .from('agent_action_proposals')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(options.limit ?? 50, 1), 200))
  if (options.dotId) query = query.eq('dot_id', options.dotId)
  if (options.status) query = query.eq('status', options.status)
  const { data, error } = await query
  if (error) throw new Error(`Could not list proposals: ${error.message}`)
  return (data ?? []) as AgentProposal[]
}

/**
 * Runs an approved action through Conduit's own tables. Only the allowlisted
 * action types exist; each one can only reduce or annotate sending.
 */
export async function executeAgentAction(
  action: AgentAction,
  client: SupabaseClient
): Promise<Record<string, unknown>> {
  switch (action.type) {
    case 'campaign_pause': {
      const { data, error } = await client
        .from('campaigns')
        .update({ status: 'paused', updated_at: new Date().toISOString() })
        .eq('id', action.campaignId)
        .eq('status', 'running')
        .select('id')
      if (error) throw new Error(`Pause failed: ${error.message}`)
      return (data ?? []).length > 0
        ? { paused: true, campaignId: action.campaignId }
        : { paused: false, campaignId: action.campaignId, note: 'Campaign was not running.' }
    }
    case 'suppression_add': {
      const email = action.email.toLowerCase().trim()
      // suppression_list.domain is the *sending* domain; sends are checked by
      // email across all domains, so the default only affects reporting.
      const domain = (action.domain || 'gateways.global').toLowerCase().trim()
      const { error } = await client
        .from('suppression_list')
        .upsert(
          { domain, email, reason: action.reason },
          { onConflict: 'domain,email', ignoreDuplicates: true }
        )
      if (error) throw new Error(`Suppression failed: ${error.message}`)
      return { suppressed: true, email, domain }
    }
    case 'recommendation':
      return { recorded: true, note: 'No automatic change; follow up manually.' }
  }
}

export type DecisionOutcome =
  | { ok: true; proposal: AgentProposal }
  | { ok: false; status: 404 | 409 | 410; error: string; proposal?: AgentProposal }

/**
 * Approve or reject a pending proposal. The pending -> executing/rejected
 * transition is a conditional update, so two operators (or a double click)
 * can never execute the same proposal twice.
 */
export async function decideProposal(
  id: string,
  decision: 'approve' | 'reject',
  actor: string,
  client?: SupabaseClient | null,
  now = Date.now()
): Promise<DecisionOutcome> {
  const db = requireClient(client)
  const { data: existing, error: readError } = await db
    .from('agent_action_proposals')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (readError) throw new Error(`Could not read proposal: ${readError.message}`)
  if (!existing) return { ok: false, status: 404, error: 'Proposal not found.' }
  const proposal = existing as AgentProposal
  if (proposal.status !== 'pending') {
    return { ok: false, status: 409, error: `Proposal is already ${proposal.status}.`, proposal }
  }

  const decidedAt = new Date(now).toISOString()
  const claim = async (status: ProposalStatus, extra: Record<string, unknown> = {}) => {
    const { data, error } = await db
      .from('agent_action_proposals')
      .update({ status, decided_by: actor, decided_at: decidedAt, ...extra })
      .eq('id', id)
      .eq('status', 'pending')
      .select()
      .maybeSingle()
    if (error) throw new Error(`Could not update proposal: ${error.message}`)
    return data as AgentProposal | null
  }
  const lost = (): DecisionOutcome => ({
    ok: false,
    status: 409,
    error: 'Another operator decided this proposal first.',
  })

  if (decision === 'approve' && isProposalExpired(proposal.created_at, now)) {
    const expired = await claim('expired')
    if (!expired) return lost()
    await writeAudit(db, actor, 'agent_proposal_expired', { proposal_id: id }, campaignIdOf(proposal.payload))
    return { ok: false, status: 410, error: 'Proposal expired; ask the Dot to propose it again.', proposal: expired }
  }

  if (decision === 'reject') {
    const rejected = await claim('rejected')
    if (!rejected) return lost()
    await writeAudit(
      db,
      actor,
      'agent_proposal_rejected',
      { proposal_id: id, dot_id: proposal.dot_id, action_type: proposal.action_type },
      campaignIdOf(proposal.payload)
    )
    return { ok: true, proposal: rejected }
  }

  // Re-validate the stored payload: the table is the trust boundary, not the insert.
  const parsed = agentActionSchema.safeParse(proposal.payload)
  const executing = await claim('executing')
  if (!executing) return lost()

  let status: ProposalStatus = 'executed'
  let result: Record<string, unknown>
  try {
    if (!parsed.success) throw new Error('Stored proposal payload is not an allowed action.')
    result = await executeAgentAction(parsed.data, db)
  } catch (err) {
    status = 'failed'
    result = { error: err instanceof Error ? err.message : String(err) }
  }

  const { data: finished, error: finishError } = await db
    .from('agent_action_proposals')
    .update({ status, result })
    .eq('id', id)
    .select()
    .single()
  if (finishError) throw new Error(`Could not record result: ${finishError.message}`)

  await writeAudit(
    db,
    actor,
    status === 'executed' ? 'agent_proposal_approved' : 'agent_proposal_failed',
    { proposal_id: id, dot_id: proposal.dot_id, action_type: proposal.action_type, result },
    campaignIdOf(proposal.payload)
  )
  return { ok: true, proposal: finished as AgentProposal }
}

/**
 * Read-only snapshot for Dots. Excludes audit `detail` and lead data so
 * recipient addresses are not forwarded to the model provider.
 */
export async function buildAgentOverview(client?: SupabaseClient | null) {
  const db = requireClient(client)
  const [campaigns, warmup, audit, pending] = await Promise.all([
    db
      .from('campaigns')
      .select('id, name, domain, status, total_leads, sent_count, delivered_count, bounced_count, replied_count, updated_at')
      .order('updated_at', { ascending: false })
      .limit(50),
    allRows(db
      .from('mailbox_warmup')
      .select('mailbox, ramp_day, daily_cap, target_cap, sent_today, bounces_today, complaints_today, consecutive_clean_days'), 'mailbox'),
    db
      .from('audit_log')
      .select('actor, action, campaign_id, created_at')
      .order('created_at', { ascending: false })
      .limit(25),
    db
      .from('agent_action_proposals')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
  ])
  const firstError = [campaigns, warmup, audit, pending].find((r) => r.error)?.error
  if (firstError) throw new Error(`Overview query failed: ${firstError.message}`)
  return {
    generatedAt: new Date().toISOString(),
    campaigns: campaigns.data ?? [],
    mailboxWarmup: warmup.data ?? [],
    recentAudit: audit.data ?? [],
    pendingProposals: pending.count ?? 0,
  }
}
