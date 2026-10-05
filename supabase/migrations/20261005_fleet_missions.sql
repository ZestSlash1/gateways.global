-- Fleet Missions and Mission Leads Schema
-- Supports individual Dot mission campaigns, custom HTML copy, AI infill,
-- lead quota carving, ESP provider balancing, and post-mission audit metrics.

CREATE TABLE IF NOT EXISTS fleet_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dot_id text NOT NULL REFERENCES fleet_agents(dot_id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  body_html text NOT NULL,
  ai_prompt text,
  ai_fallback_text text DEFAULT 'I came across your profile and wanted to connect directly.',
  target_lead_count int NOT NULL DEFAULT 100,
  sent_count int NOT NULL DEFAULT 0,
  bounced_count int NOT NULL DEFAULT 0,
  complaint_count int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft', -- 'draft', 'running', 'auditing', 'completed', 'paused'
  audit_started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fleet_missions_dot_status
  ON fleet_missions (dot_id, status);

CREATE INDEX IF NOT EXISTS idx_fleet_missions_status_audit
  ON fleet_missions (status, audit_started_at);

CREATE TABLE IF NOT EXISTS fleet_mission_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id uuid NOT NULL REFERENCES fleet_missions(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  esp_provider text NOT NULL, -- 'google', 'microsoft', 'yahoo', 'corporate'
  queue_order int NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'bounced', 'failed'
  sent_at timestamptz,
  error_message text,
  CONSTRAINT uq_mission_lead UNIQUE (mission_id, lead_id)
);


CREATE INDEX IF NOT EXISTS idx_mission_leads_status_order
  ON fleet_mission_leads (mission_id, status, queue_order);

ALTER TABLE fleet_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fleet_mission_leads ENABLE ROW LEVEL SECURITY;
