# Phase 2: Dot Fleet Engine & 1,000/day Paced Dispatch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy the 100+ Dot Fleet Engine that maps OpenDots AI personas 1:1 to Mailcow mailboxes, injects per-Dot sender identities (name, title, signature) into campaign outreach, and paces up to 1,000 emails/day evenly across the fleet under deliverability and warmup constraints.

**Architecture:** A Supabase `fleet_agents` table linking Dots to `mailboxes`, a centralized `fleet-service.ts` for provisioning and pool aggregation, enriched persona interpolation in `blast-worker.ts`, a dedicated Fleet management API, an updated Telegram `/dots` status parser, and an interactive Fleet tab on `/agents`.

**Tech Stack:** TypeScript, Next.js (App Router), Supabase (PostgreSQL), node:test, React / Tailwind CSS.

**Spec:** `docs/superpowers/specs/2026-10-05-dot-fleet-and-telegram-c2-design.md`

## Global Constraints

- Never send without checking `checkWarmupAllowed` for each mailbox.
- Maintain 1:1 invariant: 1 Dot persona per Mailcow mailbox (`uq_fleet_dot`, `uq_fleet_mailbox`).
- Support up to 100+ Dots with linear distribution and jittered pacing.
- Interpolate persona variables (`{{sender_name}}`, `{{sender_title}}`, `{{sender_signature}}`) per recipient according to assigned mailbox Dot persona.
- Keep all admin actions protected by operator/admin role check.
- Fail gracefully when database or mailboxes are unconfigured.

---

### Task 1: Supabase Migration for `fleet_agents` Table

**Files:**
- Create: `supabase/migrations/20261005_fleet_agents.sql`
- Modify: `scripts/opendots/deploy.sh`

**Interfaces:**
- Produces: `fleet_agents` PostgreSQL table with UUID id, `dot_id`, `mailbox_id`, `display_name`, `title`, `signature_html`, `is_active`, timestamps, and unique constraints.

- [ ] **Step 1: Write migration SQL file**
Create `supabase/migrations/20261005_fleet_agents.sql` with table definition, foreign keys to `mailboxes(id)`, unique constraints, indexes on `(is_active, created_at)`, and RLS enablement.

- [ ] **Step 2: Update `deploy.sh` migration list**
Ensure `deploy.sh` applies both `20261003_agent_action_proposals.sql` and `20261005_fleet_agents.sql`.

- [ ] **Step 3: Commit migration**
Run: `git add supabase/migrations/20261005_fleet_agents.sql scripts/opendots/deploy.sh && git commit -m "feat(fleet): add fleet_agents schema migration"`

---

### Task 2: Fleet Core Service & Paced Distribution (`fleet-service.ts`)

**Files:**
- Create: `src/lib/server/fleet-service.ts`
- Create: `src/lib/server/fleet-service.test.ts`

**Interfaces:**
- Consumes: Supabase database client (`getSupabaseAdminClient` or `supabase`)
- Produces: `listFleetAgents(): Promise<FleetAgentRow[]>`
- Produces: `syncFleetWithMailboxes(options?: { defaultTitle?: string }): Promise<SyncResult>`
- Produces: `getFleetSendingPool(): Promise<FleetSendingPoolItem[]>`
- Produces: `toggleFleetAgent(dotId: string, isActive: boolean): Promise<boolean>`
- Produces: `calculatePacedDelays(dailyVolume: number, activeDotCount: number, daylightHours?: number): PacingMetrics`

- [ ] **Step 1: Write failing tests in `src/lib/server/fleet-service.test.ts`**
Test:
  - `calculatePacedDelays`: 1,000 emails across 50 Dots over 10 daylight hours yields ~2 emails/Dot/hour (~1800s average delay per Dot).
  - `calculatePacedDelays`: 1,000 emails across 100 Dots over 10 daylight hours yields ~1 email/Dot/hour (~3600s delay per Dot).
  - `syncFleetWithMailboxes`: associates unmapped mailboxes to generated Dot personas.
  - `getFleetSendingPool`: filters out inactive Dots and respects mailbox warmup allowances.

- [ ] **Step 2: Run tests to verify failure**
Run: `npx tsx --test src/lib/server/fleet-service.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/server/fleet-service.ts`**
Write functions with robust error handling, Supabase queries, and pacing math.

- [ ] **Step 4: Run tests to verify pass**
Run: `npx tsx --test src/lib/server/fleet-service.test.ts`
Expected: PASS (all tests pass).

- [ ] **Step 5: Commit changes**
Run: `git add src/lib/server/fleet-service.ts src/lib/server/fleet-service.test.ts && git commit -m "feat(fleet): implement fleet service and paced distribution engine"`

---

### Task 3: 1:1 Persona Interpolation in Campaign Dispatch (`blast-worker.ts`)

**Files:**
- Modify: `src/lib/server/blast-worker.ts`
- Create: `src/lib/server/fleet-blast.test.ts`

**Interfaces:**
- Consumes: `getFleetSendingPool()` from `fleet-service.ts`
- Produces: Persona merge variables for each recipient based on assigned Dot mailbox:
  - `sender_name`: Dot display name
  - `sender_title`: Dot business title
  - `sender_signature`: Dot HTML/plain signature

- [ ] **Step 1: Write failing tests in `src/lib/server/fleet-blast.test.ts`**
Verify:
  - When leads are queued with fleet mailboxes, persona variables are dynamically interpolated for each assigned Dot.
  - If Mailbox A belongs to Dot "Alice (BDR)", recipients assigned to Mailbox A get `sender_name: 'Alice'`.
  - If Mailbox B belongs to Dot "Bob (AE)", recipients assigned to Mailbox B get `sender_name: 'Bob'`.

- [ ] **Step 2: Run test to verify failure**
Run: `npx tsx --test src/lib/server/fleet-blast.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `blast-worker.ts`**
Load fleet persona mappings when distributing leads or draining queues, merging `sender_name`, `sender_title`, and `sender_signature` into recipient merge fields.

- [ ] **Step 4: Run test to verify pass**
Run: `npx tsx --test src/lib/server/fleet-blast.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit changes**
Run: `git add src/lib/server/blast-worker.ts src/lib/server/fleet-blast.test.ts && git commit -m "feat(fleet): integrate 1:1 Dot persona variables into blast worker"`

---

### Task 4: Fleet Management API Endpoints

**Files:**
- Create: `src/app/api/fleet/route.ts`
- Create: `src/app/api/fleet/[id]/route.ts`
- Modify: `src/lib/server/opendots-proxy.ts` (if needed for route registration)

**Interfaces:**
- `GET /api/fleet`: List all fleet agents with mailbox info and send metrics.
- `POST /api/fleet`: Bulk sync/provision fleet Dots for all mailboxes.
- `PATCH /api/fleet/[id]`: Toggle active state or update persona display name/title/signature.

- [ ] **Step 1: Create `src/app/api/fleet/route.ts`**
Implement GET (list) and POST (sync) with role-based auth (`requireRole(req, 'operator')`).

- [ ] **Step 2: Create `src/app/api/fleet/[id]/route.ts`**
Implement PATCH with role-based auth (`requireRole(req, 'admin')`) to update persona details or toggle active status.

- [ ] **Step 3: Run typecheck**
Run: `npx next typegen && npx tsc --noEmit`
Expected: Clean.

- [ ] **Step 4: Commit changes**
Run: `git add src/app/api/fleet/ && git commit -m "feat(fleet): create fleet management API endpoints"`

---

### Task 5: Enhance Telegram Bot C2 for Fleet Monitoring (`telegram-bot.ts`)

**Files:**
- Modify: `src/lib/server/telegram-bot.ts`
- Modify: `src/lib/server/telegram-bot.test.ts`

**Interfaces:**
- Updates `/dots` command to display:
  - Total Fleet Agents (Active / Inactive).
  - Capacity: Max daily emails based on active Dots (e.g. 50 active Dots x 20/day = 1,000/day).
  - Real-time progress towards 1,000 daily target.
  - Per-Dot summary table.

- [ ] **Step 1: Update tests in `telegram-bot.test.ts`**
Test that `/dots` outputs the fleet capacity and active Dot count.

- [ ] **Step 2: Run test to verify failure**
Run: `npx tsx --test src/lib/server/telegram-bot.test.ts`
Expected: FAIL on new assertions.

- [ ] **Step 3: Update `formatFleetStatus` in `telegram-bot.ts`**
Query `fleet_agents` and `mailbox_warmup` to compute aggregate fleet capacity and format an executive summary.

- [ ] **Step 4: Run test to verify pass**
Run: `npx tsx --test src/lib/server/telegram-bot.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit changes**
Run: `git add src/lib/server/telegram-bot.ts src/lib/server/telegram-bot.test.ts && git commit -m "feat(telegram): upgrade /dots command with fleet capacity metrics"`

---

### Task 6: Fleet Management UI in Conduit Dashboard (`/agents`)

**Files:**
- Create: `src/components/agents/FleetPanel.tsx`
- Modify: `src/app/agents/page.tsx`

**Interfaces:**
- Adds "Fleet" tab to the `/agents` page.
- Displays summary cards: Active Dots, Fleet Daily Capacity, Emails Sent Today, Warmup Compliance.
- Displays table of all Dots with Mailbox address, Title, Daily Sent, Warmup Limit, and an instant Active toggle.
- Includes "Sync Mailboxes with Fleet" button.

- [ ] **Step 1: Create `src/components/agents/FleetPanel.tsx`**
Build interactive React component with search, pagination, bulk sync button, and toggle switches.

- [ ] **Step 2: Embed Fleet tab in `src/app/agents/page.tsx`**
Add 'fleet' to active tab state and render `FleetPanel`.

- [ ] **Step 3: Run typecheck and tests**
Run: `npx next typegen && npx tsc --noEmit && npm run build`
Expected: Clean build.

- [ ] **Step 4: Commit changes**
Run: `git add src/components/agents/FleetPanel.tsx src/app/agents/page.tsx && git commit -m "feat(fleet): add fleet management UI to /agents dashboard"`

---

### Task 7: Server Deploy & Verification

**Files:**
- Update `scripts/opendots/deploy.sh` (add new files to `ADDED` and migrations)
- Deploy to: `gateways-global-mail`

- [ ] **Step 1: Apply SQL migration to server Supabase**
Run migration against Postgres via ssh.

- [ ] **Step 2: Deploy updated Conduit build**
Run: `bash scripts/opendots/deploy.sh`

- [ ] **Step 3: Smoke test live endpoints**
Verify `/api/fleet`, `/api/webhooks/telegram`, and `/agents` dashboard on production.
