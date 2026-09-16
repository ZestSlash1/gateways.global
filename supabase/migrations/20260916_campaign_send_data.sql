-- Migration: Campaign, Mailbox, Send-Stats, Blast Queue, and Leads tables
-- Date: 2026-09-16
-- These tables back src/lib/supabase.ts's fetchSendStats/fetchMailboxes/fetchCampaigns/
-- insertBlastQueue functions and src/lib/leads-store.ts, which previously had no
-- backing tables and always fell back to hardcoded mock data.

-- 1. campaigns
CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  name text NOT NULL,
  subject text NOT NULL,
  body_template text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'running', 'paused', 'completed')),
  total_leads integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  delivered_count integer NOT NULL DEFAULT 0,
  opened_count integer NOT NULL DEFAULT 0,
  replied_count integer NOT NULL DEFAULT 0,
  bounced_count integer NOT NULL DEFAULT 0,
  throttling jsonb NOT NULL DEFAULT '{"minDelaySeconds":20,"maxDelaySeconds":45,"maxPerHour":180,"selectedMailboxes":[]}',
  ramp_day integer DEFAULT 1,
  daily_target integer DEFAULT 50,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_domain ON campaigns (domain);

-- 2. mailboxes
CREATE TABLE IF NOT EXISTS mailboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  email text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('Google Workspace', 'Microsoft 365', 'Custom SMTP')),
  warmup_stage text NOT NULL DEFAULT 'Day 1',
  daily_limit integer NOT NULL DEFAULT 50,
  sent_today integer NOT NULL DEFAULT 0,
  health_score integer NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'warming' CHECK (status IN ('active', 'warming', 'paused')),
  created_at timestamptz DEFAULT now(),
  CONSTRAINT mailboxes_domain_email_key UNIQUE (domain, email)
);

CREATE INDEX IF NOT EXISTS idx_mailboxes_domain ON mailboxes (domain);

-- 3. send_stats (daily rollups per domain, aggregated by campaign-store.loadRealData)
CREATE TABLE IF NOT EXISTS send_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  sent_count integer NOT NULL DEFAULT 0,
  delivered_count integer NOT NULL DEFAULT 0,
  bounced_count integer NOT NULL DEFAULT 0,
  opened_count integer NOT NULL DEFAULT 0,
  clicked_count integer NOT NULL DEFAULT 0,
  replied_count integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_send_stats_domain_created ON send_stats (domain, created_at);

-- 4. blast_queue
CREATE TABLE IF NOT EXISTS blast_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid,
  recipient_email text NOT NULL,
  recipient_data jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'bounced', 'failed')),
  assigned_mailbox text,
  error_message text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blast_queue_campaign_status ON blast_queue (campaign_id, status);

-- 5. leads (text id: the app generates its own client-side lead ids, not uuids)
CREATE TABLE IF NOT EXISTS leads (
  id text PRIMARY KEY,
  domain text NOT NULL,
  email text NOT NULL,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  company text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed', 'bounced', 'callback-requested')),
  tags text[] NOT NULL DEFAULT '{}',
  score integer NOT NULL DEFAULT 0,
  custom_fields jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT leads_domain_email_key UNIQUE (domain, email)
);

CREATE INDEX IF NOT EXISTS idx_leads_domain ON leads (domain);
