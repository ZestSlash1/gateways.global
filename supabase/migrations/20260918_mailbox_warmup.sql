-- Migration: Mailbox Warmup Schedule & State
-- Date: 2026-09-18
-- Tracks per-mailbox warmup ramp schedule, daily caps, and sent counts.

CREATE TABLE IF NOT EXISTS mailbox_warmup (
  mailbox text PRIMARY KEY,          -- e.g. 'dispatch@gateways.global'
  started_at timestamptz NOT NULL DEFAULT now(),
  ramp_day int NOT NULL DEFAULT 1,
  daily_cap int NOT NULL DEFAULT 20, -- conservative Day-1 default
  sent_today int NOT NULL DEFAULT 0,
  last_sent_date date,
  updated_at timestamptz DEFAULT now()
);

-- Seed initial rows for active sending mailboxes if not already present
INSERT INTO mailbox_warmup (mailbox, started_at, ramp_day, daily_cap, sent_today, last_sent_date)
VALUES
  ('dispatch@gateways.global', '2026-09-16 19:44:07+00', 2, 20, 0, '2026-09-17'),
  ('payments@gateways.global', '2026-09-16 19:44:07+00', 2, 20, 0, '2026-09-17')
ON CONFLICT (mailbox) DO NOTHING;

-- Also ensure dispatch@gateways.global exists in the mailboxes table
INSERT INTO mailboxes (domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status)
VALUES
  ('gateways.global', 'dispatch@gateways.global', 'Custom SMTP', 'Day 2', 20, 0, 100, 'warming')
ON CONFLICT (domain, email) DO NOTHING;
