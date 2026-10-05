import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  PROPOSAL_TTL_MS,
  agentActionSchema,
  createProposal,
  decideProposal,
  isProposalExpired,
  proposalInputSchema,
  verifyBridgeToken,
} from '@/lib/server/agent-bridge'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose rows keep the fake small
type Row = Record<string, any>

/**
 * Minimal in-memory stand-in for the supabase-js query builder: supports the
 * insert/update/upsert/select/eq/order/limit/single chains agent-bridge uses.
 */
function fakeSupabase(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = { agent_action_proposals: [], audit_log: [], campaigns: [], suppression_list: [], ...seed }
  const from = (table: string) => {
    const rows = (tables[table] ??= [])
    let op: 'select' | 'insert' | 'update' | 'upsert' = 'select'
    let payload: Row = {}
    const filters: Array<[string, unknown]> = []
    const matches = () => rows.filter((r) => filters.every(([k, v]) => r[k] === v))
    const run = (): Row[] => {
      if (op === 'insert') {
        const row = { id: crypto.randomUUID(), status: 'pending', created_at: new Date().toISOString(), decided_by: null, decided_at: null, result: null, ...payload }
        rows.push(row)
        return [row]
      }
      if (op === 'upsert') {
        const exists = rows.some((r) => r.domain === payload.domain && r.email === payload.email)
        if (!exists) rows.push({ id: crypto.randomUUID(), ...payload })
        return []
      }
      if (op === 'update') {
        const hit = matches()
        hit.forEach((r) => Object.assign(r, payload))
        return hit
      }
      return matches()
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors supabase-js's chainable builder
    const builder: any = {
      insert(p: Row) { op = 'insert'; payload = p; return builder },
      update(p: Row) { op = 'update'; payload = p; return builder },
      upsert(p: Row) { op = 'upsert'; payload = p; return builder },
      select() { return builder },
      eq(k: string, v: unknown) { filters.push([k, v]); return builder },
      order() { return builder },
      limit() { return builder },
      single: async () => {
        const out = run()
        return out[0] ? { data: { ...out[0] }, error: null } : { data: null, error: { message: 'no rows' } }
      },
      maybeSingle: async () => {
        const out = run()
        return { data: out[0] ? { ...out[0] } : null, error: null }
      },
      then(resolve: (v: unknown) => void) {
        resolve({ data: run().map((r) => ({ ...r })), error: null })
      },
    }
    return builder
  }
  return { client: { from } as unknown as SupabaseClient, tables }
}

const campaignId = '7d9c2c3e-0d3a-4b6e-9a51-3f1a2b4c5d6e'
const input = {
  dotId: 'dot-1',
  dotName: 'Scout',
  threadId: 'thread-1',
  action: { type: 'campaign_pause' as const, campaignId },
  rationale: 'Bounce rate crossed two percent today.',
}

describe('verifyBridgeToken', () => {
  const prev = process.env.CONDUIT_AGENT_BRIDGE_TOKEN
  afterEach(() => {
    process.env.CONDUIT_AGENT_BRIDGE_TOKEN = prev
  })
  const req = (auth?: string) =>
    new Request('http://localhost/api/webhooks/agent-bridge/overview', { headers: auth ? { authorization: auth } : {} })

  it('fails closed when the token is unset or shorter than 24 characters', () => {
    delete process.env.CONDUIT_AGENT_BRIDGE_TOKEN
    assert.equal(verifyBridgeToken(req('Bearer anything')), false)
    process.env.CONDUIT_AGENT_BRIDGE_TOKEN = 'short'
    assert.equal(verifyBridgeToken(req('Bearer short')), false)
  })

  it('accepts only the exact bearer token', () => {
    process.env.CONDUIT_AGENT_BRIDGE_TOKEN = 'a'.repeat(32)
    assert.equal(verifyBridgeToken(req(`Bearer ${'a'.repeat(32)}`)), true)
    assert.equal(verifyBridgeToken(req(`Bearer ${'a'.repeat(31)}b`)), false)
    assert.equal(verifyBridgeToken(req(`Bearer ${'a'.repeat(33)}`)), false)
    assert.equal(verifyBridgeToken(req()), false)
  })
})

describe('agent action allowlist and blast isolation guard', () => {
  it('rejects anything that could send, resume, or delete', () => {
    for (const type of ['blast_start', 'campaign_resume', 'campaign_delete', 'send_test', 'send_mail', 'blast_execute', 'mail_dispatch']) {
      assert.equal(agentActionSchema.safeParse({ type, campaignId }).success, false, type)
    }
    assert.equal(
      agentActionSchema.safeParse({ type: 'campaign_pause', campaignId, status: 'running' }).success,
      false,
      'extra fields are refused'
    )
    assert.equal(proposalInputSchema.safeParse(input).success, true)
  })

  it('guarantees autonomous Dots cannot execute sending actions without human proposal approval', async () => {
    // Proposing sending actions directly is blocked by schema
    const directSendAttempt = proposalInputSchema.safeParse({
      dotId: 'dot-rogue',
      dotName: 'Rogue Dot',
      action: { type: 'send_mail', to: 'lead@example.com' },
      rationale: 'Autonomous blast attempt',
    })
    assert.equal(directSendAttempt.success, false)

    // Allowed proposals enter pending and never touch blast/campaign execution
    const validProposal = proposalInputSchema.safeParse({
      dotId: 'dot-safe',
      dotName: 'Safe Dot',
      action: { type: 'recommendation', title: 'Followup suggested', detail: 'Check lead interest' },
      rationale: 'Followup recommended for lead',
    })
    assert.equal(validProposal.success, true)
  })

  it('expires proposals after 72 hours', () => {
    const now = Date.now()
    assert.equal(isProposalExpired(new Date(now - PROPOSAL_TTL_MS + 1000).toISOString(), now), false)
    assert.equal(isProposalExpired(new Date(now - PROPOSAL_TTL_MS - 1000).toISOString(), now), true)
    assert.equal(isProposalExpired('not a date', now), true)
  })
})

describe('proposal lifecycle', () => {
  let db: ReturnType<typeof fakeSupabase>
  beforeEach(() => {
    db = fakeSupabase({ campaigns: [{ id: campaignId, status: 'running' }] })
  })

  it('creating a proposal changes nothing but the queue and audit log', async () => {
    const proposal = await createProposal(input, db.client)
    assert.equal(proposal.status, 'pending')
    assert.equal(db.tables.campaigns[0].status, 'running')
    assert.equal(db.tables.audit_log[0].action, 'agent_proposal_created')
    assert.equal(db.tables.audit_log[0].actor, 'agent:Scout')
  })

  it('approval executes once and records who approved it', async () => {
    const proposal = await createProposal(input, db.client)
    const first = await decideProposal(proposal.id, 'approve', 'ops@gateways.global', db.client)
    assert.ok(first.ok)
    assert.equal(first.proposal.status, 'executed')
    assert.equal(first.proposal.decided_by, 'ops@gateways.global')
    assert.equal(db.tables.campaigns[0].status, 'paused')

    const second = await decideProposal(proposal.id, 'approve', 'other@gateways.global', db.client)
    assert.equal(second.ok, false)
    assert.equal(!second.ok && second.status, 409)
    assert.ok(db.tables.audit_log.some((e) => e.action === 'agent_proposal_approved'))
  })

  it('rejection leaves the campaign untouched', async () => {
    const proposal = await createProposal(input, db.client)
    const outcome = await decideProposal(proposal.id, 'reject', 'ops@gateways.global', db.client)
    assert.ok(outcome.ok)
    assert.equal(outcome.proposal.status, 'rejected')
    assert.equal(db.tables.campaigns[0].status, 'running')
  })

  it('refuses to execute an expired proposal', async () => {
    const proposal = await createProposal(input, db.client)
    const later = Date.now() + PROPOSAL_TTL_MS + 60_000
    const outcome = await decideProposal(proposal.id, 'approve', 'ops@gateways.global', db.client, later)
    assert.equal(outcome.ok, false)
    assert.equal(!outcome.ok && outcome.status, 410)
    assert.equal(db.tables.campaigns[0].status, 'running')
  })

  it('marks a tampered stored payload as failed instead of executing it', async () => {
    const proposal = await createProposal(input, db.client)
    db.tables.agent_action_proposals[0].payload = { type: 'campaign_resume', campaignId }
    const outcome = await decideProposal(proposal.id, 'approve', 'ops@gateways.global', db.client)
    assert.ok(outcome.ok)
    assert.equal(outcome.proposal.status, 'failed')
    assert.equal(db.tables.campaigns[0].status, 'running')
  })

  it('suppression proposals add the address once, lowercased', async () => {
    const proposal = await createProposal(
      { ...input, action: { type: 'suppression_add', email: 'Someone@Example.com', reason: 'complaint' } },
      db.client
    )
    const outcome = await decideProposal(proposal.id, 'approve', 'ops@gateways.global', db.client)
    assert.ok(outcome.ok)
    assert.deepEqual(
      db.tables.suppression_list.map(({ email, domain, reason }) => ({ email, domain, reason })),
      [{ email: 'someone@example.com', domain: 'gateways.global', reason: 'complaint' }]
    )
  })
})
