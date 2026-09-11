-- Migration: Enforcement and UX Data Layer
-- Date: 2026-09-12

-- 1. Create suppression_list table
CREATE TABLE IF NOT EXISTS suppression_list (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  email text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('hard_bounce', 'complaint', 'unsubscribe', 'manual')),
  campaign_id uuid,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT suppression_list_domain_email_key UNIQUE (domain, email)
);

CREATE INDEX IF NOT EXISTS idx_suppression_list_domain_email ON suppression_list (domain, email);

-- 2. Create domain_settings table
CREATE TABLE IF NOT EXISTS domain_settings (
  domain text PRIMARY KEY,
  business_name text NOT NULL,
  mailing_address text NOT NULL,
  unsubscribe_url text NOT NULL,
  updated_at timestamptz DEFAULT now()
);

-- 3. Create audit_log table
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  action text NOT NULL,
  campaign_id uuid,
  detail jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_campaign_created ON audit_log (campaign_id, created_at);

-- 4. Create message_templates table
CREATE TABLE IF NOT EXISTS message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  name text NOT NULL,
  subject text NOT NULL,
  body_template text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- 5. Ensure campaigns table has ramp_day and daily_target columns
DO $\$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'campaigns') THEN
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS ramp_day integer DEFAULT 1;
    ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS daily_target integer DEFAULT 50;
  END IF;
END $\$;
