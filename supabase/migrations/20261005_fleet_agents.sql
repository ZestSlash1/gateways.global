-- OpenDots Fleet Agents Table
-- Maps OpenDots AI personas 1:1 to dedicated Mailcow mailboxes.
-- Tracks display name, title, personalized signature, and active status.

CREATE TABLE IF NOT EXISTS fleet_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dot_id text NOT NULL,
  mailbox_id uuid NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  title text,
  signature_html text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_fleet_dot UNIQUE (dot_id),
  CONSTRAINT uq_fleet_mailbox UNIQUE (mailbox_id)
);

CREATE INDEX IF NOT EXISTS idx_fleet_agents_active
  ON fleet_agents (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fleet_agents_mailbox
  ON fleet_agents (mailbox_id);

CREATE INDEX IF NOT EXISTS idx_fleet_agents_dot
  ON fleet_agents (dot_id);

-- Enable RLS (Service role can read/write, anon restricted)
ALTER TABLE fleet_agents ENABLE ROW LEVEL SECURITY;
