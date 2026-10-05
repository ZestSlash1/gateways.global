-- OpenDots agent approval queue.
-- Dots (via /api/webhooks/agent-bridge/proposals) can only insert pending proposals.
-- An operator approves or rejects them in /agents; approval runs the action
-- through Conduit's own code (src/lib/server/agent-bridge.ts).

CREATE TABLE IF NOT EXISTS agent_action_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dot_id text NOT NULL,
  dot_name text NOT NULL,
  thread_id text,
  action_type text NOT NULL CHECK (action_type IN ('campaign_pause', 'suppression_add', 'recommendation')),
  payload jsonb NOT NULL,
  rationale text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'executing', 'executed', 'rejected', 'failed', 'expired')),
  decided_by text,
  decided_at timestamptz,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_action_proposals_status_created
  ON agent_action_proposals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_action_proposals_dot_created
  ON agent_action_proposals (dot_id, created_at DESC);

-- Service-role only: no anon/authenticated policies, so the browser's anon key
-- cannot read or approve proposals. Conduit's API routes use the service role.
ALTER TABLE agent_action_proposals ENABLE ROW LEVEL SECURITY;
