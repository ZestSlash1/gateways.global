-- Migration: Mailbox Warmup Schedule & State
-- Date: 2026-09-18
-- Tracks per-mailbox warmup ramp schedule, daily caps, sent counts, and adaptive feedback metrics.

CREATE TABLE IF NOT EXISTS mailbox_warmup (
  mailbox text PRIMARY KEY,          -- e.g. 'dispatch@gateways.global'
  started_at timestamptz NOT NULL DEFAULT now(),
  ramp_day int NOT NULL DEFAULT 1,
  daily_cap int NOT NULL DEFAULT 250,   -- adaptive start cap (B.1a)
  target_cap int NOT NULL DEFAULT 25000, -- target ceiling (client target: 20k-30k/day)
  sent_today int NOT NULL DEFAULT 0,
  bounces_today int NOT NULL DEFAULT 0,
  complaints_today int NOT NULL DEFAULT 0,
  bounces_yesterday int NOT NULL DEFAULT 0,
  complaints_yesterday int NOT NULL DEFAULT 0,
  sent_yesterday int NOT NULL DEFAULT 0,
  consecutive_clean_days int NOT NULL DEFAULT 0,
  last_sent_date date,
  updated_at timestamptz DEFAULT now()
);

-- Ensure columns exist if table was already created in earlier version
ALTER TABLE mailbox_warmup
  ADD COLUMN IF NOT EXISTS target_cap int NOT NULL DEFAULT 25000,
  ADD COLUMN IF NOT EXISTS bounces_today int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS complaints_today int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bounces_yesterday int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS complaints_yesterday int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sent_yesterday int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consecutive_clean_days int NOT NULL DEFAULT 0;

-- Seed initial rows for active sending mailboxes if not already present
INSERT INTO mailbox_warmup (
  mailbox, started_at, ramp_day, daily_cap, target_cap, sent_today,
  bounces_today, complaints_today, bounces_yesterday, complaints_yesterday, sent_yesterday, consecutive_clean_days, last_sent_date
)
VALUES
  ('dispatch@gateways.global', '2026-09-16 19:44:07+00', 2, 250, 25000, 0, 0, 0, 0, 0, 0, 0, '2026-09-17'),
  ('payments@gateways.global', '2026-09-16 19:44:07+00', 2, 250, 25000, 0, 0, 0, 0, 0, 0, 0, '2026-09-17')
ON CONFLICT (mailbox) DO UPDATE SET
  daily_cap = EXCLUDED.daily_cap,
  target_cap = EXCLUDED.target_cap;

-- Also ensure dispatch@gateways.global exists in the mailboxes table
INSERT INTO mailboxes (domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status)
VALUES
  ('gateways.global', 'dispatch@gateways.global', 'Custom SMTP', 'Day 2', 250, 0, 100, 'warming')
ON CONFLICT (domain, email) DO NOTHING;
