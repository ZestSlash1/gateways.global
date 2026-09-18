-- Migration: Visitor Access Page, Inbox Placement Seeds, and Sending IP Reputation
-- Creates seed_accounts, inbox_placement_results, sending_ips, ip_reputation_checks, and links mailboxes to sending_ips.

-- 1. Seed Accounts Pool
CREATE TABLE IF NOT EXISTS seed_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  email text NOT NULL UNIQUE,
  imap_host text NOT NULL,
  imap_port integer NOT NULL DEFAULT 993,
  credential_ref text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- 2. Inbox Placement Results
CREATE TABLE IF NOT EXISTS inbox_placement_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id text NOT NULL,
  seed_account_id uuid REFERENCES seed_accounts(id) ON DELETE CASCADE,
  provider text NOT NULL,
  landed_in text NOT NULL CHECK (landed_in IN ('inbox', 'spam', 'not_found')),
  checked_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbox_placement_campaign ON inbox_placement_results(campaign_id);

-- 3. Sending IPs & Reputation Tracking
CREATE TABLE IF NOT EXISTS sending_ips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address inet NOT NULL UNIQUE,
  label text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ip_reputation_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_id uuid REFERENCES sending_ips(id) ON DELETE CASCADE,
  checked_at timestamptz DEFAULT now(),
  listed boolean NOT NULL,
  listings jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ip_reputation_checks_ip ON ip_reputation_checks(ip_id, checked_at DESC);

-- 4. Extend mailboxes with sending_ip_id foreign key
ALTER TABLE mailboxes ADD COLUMN IF NOT EXISTS sending_ip_id uuid REFERENCES sending_ips(id);
