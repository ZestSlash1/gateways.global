# 100+ Dot Autonomous Cold Outreach Fleet & Telegram C2 Specification

**Date:** 2026-10-05  
**Topic:** 100+ Dot Cold Outreach Fleet, 1:1 Mailbox Personas, 1,000 sends/day Paced Dispatch, and Telegram Command & Control (C2)  
**Status:** Approved by User  

---

## 1. Executive Summary & Goals

The goal of this system is to scale cold email outreach to 1,000+ emails/day safely, sustainably, and autonomously by establishing a fleet of 100+ "Dots" (AI agent personas).
- **1:1 Mapping:** Each Dot is assigned its own dedicated Mailcow email account (`1 Dot = 1 Mailbox`).
- **Campaign Dispatch:** The operator provides campaign content, templates, variables, and spintax; the fleet engine assigns leads across the Dot personas and paces sends evenly under deliverability and warmup caps.
- **Inbound AI Triage:** Each Dot monitors its assigned mailbox for replies:
  - Auto-replies/OOF are logged and ignored.
  - Unsubscribes are automatically added to the global suppression list.
  - Interested prospects trigger AI reply drafts and push an alert to Telegram for 1-tap approval.
- **Telegram Command & Control (C2):** The entire fleet can be monitored and controlled in real-time from Telegram (`/status`, `/pause`, `/resume`, `/dots`, inline approval buttons).

---

## 2. Phased Architecture

### Phase 1: Telegram Bot Service & C2 Bridge
- **Telegram Daemon**: Standalone service (`services/telegram-bot` or integrated Next.js webhook/polling daemon) running on the server.
- **Security & Authorization**:
  - `TELEGRAM_BOT_TOKEN`: The bot API token from `@BotFather`.
  - `TELEGRAM_ADMIN_CHAT_ID`: Restricts all commands and alerts to the authorized operator only (rejects all unauthorized messages).
- **Core Commands**:
  - `/status`: Real-time fleet health (emails sent today, target progress, active campaigns, bounce rates, unread replies).
  - `/pause`: Global kill-switch: pauses all running campaigns and Dot outreach.
  - `/resume`: Unpauses and resumes scheduled drip sending.
  - `/dots`: Summary of active Dot personas, mailbox assignments, and send counts.
  - `/help`: Command guide.

### Phase 2: Dot Fleet & Multi-Mailbox Paced Engine (1,000/day)
- **Fleet Store (`fleet_agents` table in Supabase)**:
  - Links `dot_id`, `mailbox_id`, `display_name`, `status`, and `stats`.
- **Campaign Pacing Engine**:
  - Distributes campaign queue rows across all non-paused Dot mailboxes round-robin.
  - Respects per-mailbox warmup caps (`mailbox_warmup.daily_cap`, starting at 10-20/day) and domain rate limits (`DOMAIN_MAX_DAILY_VOLUME = 144`).
  - Automatically paces sending across daylight hours (e.g. 100 mailboxes sending 10-15 emails/day = 1,000-1,500 emails/day safely).

### Phase 3: Autonomous Inbound Reply Listener & 1-Tap Telegram Approvals
- **IMAP Listener**: Scans incoming mail across the Dot mailboxes.
- **Intent Classifier**:
  - Classifies incoming messages into: `auto_responder`, `unsubscribe`, `neutral_query`, or `positive_lead`.
  - Auto-suppresses unsubscriptions in `suppression_list`.
- **Telegram Interactive Alerts**:
  - Sends a formatted message with prospect info, email thread context, and the drafted AI response.
  - Inline buttons: `[✅ Approve & Send]`, `[❌ Reject]`, `[✏️ Edit in Conduit]`.
  - Clicking `Approve` dispatches the reply through the Dot's SMTP credentials and records the action in `audit_log`.

---

## 3. Data Models

### 3.1 `fleet_agents` (Supabase Table)
```sql
CREATE TABLE IF NOT EXISTS fleet_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dot_id TEXT NOT NULL,
  mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  title TEXT,
  signature_html TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_fleet_dot UNIQUE(dot_id),
  CONSTRAINT uq_fleet_mailbox UNIQUE(mailbox_id)
);
```

### 3.2 Telegram Bot Configuration (Environment Variables)
```env
TELEGRAM_BOT_TOKEN=
TELEGRAM_ADMIN_CHAT_ID=
TELEGRAM_POLLING=true
```

---

## 4. Verification & Testing Strategy
- Unit tests for Telegram command parsers and auth checks (`telegram-bot.test.ts`).
- Mock tests for `/status`, `/pause`, and `/resume` API hooks.
- Verification of deliverability rate-limiting math and concurrency guards.
