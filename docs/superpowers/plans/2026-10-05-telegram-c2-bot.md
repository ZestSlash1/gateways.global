# Phase 1: Telegram Bot Service & C2 Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a secure Telegram Bot Command & Control (C2) service that allows the operator to monitor fleet health, view metrics, and instantly pause/resume cold email campaigns and Dots from Telegram.

**Architecture:** A TypeScript daemon module with long-polling/webhook capability (`src/lib/server/telegram-bot.ts`) integrated with Conduit's database/API, gated strictly to `TELEGRAM_ADMIN_CHAT_ID`, with systemd service configuration for background execution on the server.

**Tech Stack:** TypeScript, Node.js, Fetch API, Supabase DB, node:test.

**Spec:** `docs/superpowers/specs/2026-10-05-dot-fleet-and-telegram-c2-design.md`

## Global Constraints

- Never commit `TELEGRAM_BOT_TOKEN` or `TELEGRAM_ADMIN_CHAT_ID` to git.
- Reject all Telegram updates from users whose Chat ID != `TELEGRAM_ADMIN_CHAT_ID`.
- Fail gracefully when tokens are not yet configured (log notice, do not crash).
- Maintain RBAC and audit logging for all bot actions (`/pause`, `/resume`).

---

### Task 1: Telegram Bot Core Engine & Command Handlers

**Files:**
- Create: `src/lib/server/telegram-bot.ts`
- Create: `src/lib/server/telegram-bot.test.ts`

**Interfaces:**
- Consumes: `process.env.TELEGRAM_BOT_TOKEN`, `process.env.TELEGRAM_ADMIN_CHAT_ID`
- Produces: `handleTelegramCommand(text: string, chatId: string): Promise<string>`
- Produces: `verifyTelegramSender(chatId: string): boolean`
- Produces: `sendTelegramAlert(message: string, replyMarkup?: unknown): Promise<boolean>`

- [ ] **Step 1: Write failing tests in `src/lib/server/telegram-bot.test.ts`**
Test:
  - Unauthorized chat ID is rejected.
  - `/status` generates a formatted Markdown response with send counts and active mailboxes.
  - `/pause` calls the pause handler and returns confirmation.
  - `/resume` calls the resume handler and returns confirmation.
  - `/help` returns the list of available commands.

- [ ] **Step 2: Run test to verify it fails**
Run: `npx tsx --test src/lib/server/telegram-bot.test.ts`
Expected: FAIL because `telegram-bot.ts` does not exist yet.

- [ ] **Step 3: Implement `src/lib/server/telegram-bot.ts`**
  - Implement command routing (`/status`, `/pause`, `/resume`, `/dots`, `/help`).
  - Implement Telegram MarkdownV2/HTML formatting.
  - Wire `/status` to query live Supabase statistics (today's sent emails, active mailboxes, bounce rate).
  - Wire `/pause` and `/resume` to trigger campaign state changes in `campaigns` table.
  - Implement `sendTelegramMessage` helper.

- [ ] **Step 4: Run test to verify it passes**
Run: `npx tsx --test src/lib/server/telegram-bot.test.ts`
Expected: PASS with 0 failures.

- [ ] **Step 5: Commit changes**
Run: `git commit -m "feat(telegram): implement telegram C2 bot core and command routing"`

---

### Task 2: Polling Daemon & Webhook Endpoint

**Files:**
- Create: `src/app/api/telegram/webhook/route.ts`
- Create: `scripts/telegram-daemon.mjs`
- Modify: `scripts/opendots/deploy.sh`

- [ ] **Step 1: Create Webhook Route (`src/app/api/telegram/webhook/route.ts`)**
Accept incoming POST updates from Telegram, verify secret token header or chat ID, process command, and return HTTP 200 with JSON response.

- [ ] **Step 2: Create Long-Polling Daemon Script (`scripts/telegram-daemon.mjs`)**
For local development or when webhook domain is not configured, run continuous long-polling (`getUpdates`) with exponential backoff on network errors.

- [ ] **Step 3: Verify TypeScript and test suite**
Run: `npx tsc --noEmit` and run all tests.

- [ ] **Step 4: Commit changes**
Run: `git commit -m "feat(telegram): add webhook route and background polling daemon"`

---

### Task 3: Deploy & Server Setup

**Files:**
- Deploy to: `gateways-global-mail`
- Provide: Clear instructions for creating the bot via `@BotFather` and adding `TELEGRAM_BOT_TOKEN` to `/opt/conduit-dashboard/.env.local`.

- [ ] **Step 1: Test deploy script and verify build**
Run: `npx next typegen && npx tsc --noEmit && npm run build`
Ensure clean compilation.

- [ ] **Step 2: Deploy to Hetzner server**
Run `scripts/opendots/deploy.sh` to update Conduit on the server.

- [ ] **Step 3: Document setup steps for user**
Provide one-line cmd instructions for setting up the bot token in Command Prompt.
