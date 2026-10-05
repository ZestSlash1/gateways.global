# Individual Dot Missions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform each OpenDots persona into an autonomous SDR with individual HTML pitch editing, AI dynamic infill (`{{ai_intro}}`), ESP smart balancing across mail providers, and post-mission Telegram deliverability scorecards.

**Architecture:** Database-backed mission lifecycle with `fleet_missions` and `fleet_mission_leads` tables in Supabase; pure TypeScript domain balancer and round-robin interleaver; resilient AI infill engine with strict timeout and fallback; cron/interval-driven 15-minute bounce auditing; rich slide-out Mission Drawer UI in Next.js/Tailwind; integrated deployment via `scripts/opendots/deploy.sh`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5, Supabase (PostgreSQL), Lucide Icons, Node.js Test Runner (`tsx --test`), Tailwind CSS.

**Spec:** `docs/superpowers/specs/2026-10-05-individual-dot-missions-design.md`

## Global Constraints
- Do NOT break existing campaign, mailbox, warmup, reputation, or deliverability functionality on the live server.
- All backend files must be covered by automated unit/integration tests running with `npx --node-options="--conditions=react-server" tsx --test`.
- TypeScript check `npx tsc --noEmit` must pass with 0 errors.
- Any new server files must be registered in the `ADDED` array of `scripts/opendots/deploy.sh`.
- Deployment to `gateways-global-mail` must preserve `.env.local` permissions (`chmod 600`) and verify HTTP 200 responses.

---

## File Structure

### Database Migrations
- `supabase/migrations/20261005_fleet_missions.sql`: Schema definitions for `fleet_missions` and `fleet_mission_leads`.

### Backend Engine & Logic (`src/lib/server/`)
- `src/lib/server/fleet-balancer.ts`: Domain categorizer (`google`, `microsoft`, `yahoo`, `corporate`) and round-robin interleaver.
- `src/lib/server/fleet-balancer.test.ts`: Unit tests for categorization and balanced lead interleaving.
- `src/lib/server/fleet-ai-infill.ts`: Dynamic tag parser, AI prompt generator, timeout guard, and fallback substitution.
- `src/lib/server/fleet-ai-infill.test.ts`: Unit tests for infill substitution, timeout, and fallback handling.
- `src/lib/server/fleet-mission-service.ts`: Mission lifecycle manager, lead quota allocation, send/bounce progression, and 15-minute audit finalizer.
- `src/lib/server/fleet-mission-service.test.ts`: Unit tests for mission state transitions and deliverability metric calculation.
- `src/lib/server/telegram-bot.ts`: Add `formatMissionScorecard` and `sendMissionScorecardTelegram`.
- `src/lib/server/telegram-bot.test.ts`: Unit tests for scorecard formatting and button markup.

### API Routes (`src/app/api/`)
- `src/app/api/fleet/missions/route.ts`: GET missions list, POST create new mission.
- `src/app/api/fleet/missions/[id]/route.ts`: GET single mission with lead stats, PATCH update/status (draft, running, paused).
- `src/app/api/fleet/missions/test-send/route.ts`: POST send test email using assigned Dot persona and infill renderer.
- `src/app/api/cron/audit-missions/route.ts`: Audit sweep endpoint called by scheduler to finalize completed missions and fire Telegram alerts.

### Frontend UI (`src/components/agents/`)
- `src/components/agents/MissionDrawer.tsx`: Full-featured slide-over drawer with tabs for Content (HTML & live preview), AI Infill, Quota & ESP Mix, and Test Send.
- `src/components/agents/FleetPanel.tsx`: Updated with "Configure Mission" triggers and live mission status badges (Active, Auditing, Idle).

### Deployment Script
- `scripts/opendots/deploy.sh`: Add new migration and routes to `ADDED` and run migration step.

---

## Task Decomposition

### Task 1: Database Migration for Fleet Missions

**Files:**
- Create: `supabase/migrations/20261005_fleet_missions.sql`

**Interfaces:**
- Produces: Tables `fleet_missions` and `fleet_mission_leads` with indexes and RLS policies.

- [ ] **Step 1: Write migration SQL file**
  Create `supabase/migrations/20261005_fleet_missions.sql` containing `fleet_missions` and `fleet_mission_leads` definitions matching the design spec.

- [ ] **Step 2: Verify SQL syntax**
  Verify the migration SQL conforms to PostgreSQL 15+ syntax.

- [ ] **Step 3: Commit migration**
  ```bash
  git add supabase/migrations/20261005_fleet_missions.sql
  git commit -m "feat(fleet): add fleet_missions and fleet_mission_leads migration"
  ```

---

### Task 2: ESP Smart Balancer (`fleet-balancer.ts`)

**Files:**
- Create: `src/lib/server/fleet-balancer.test.ts`
- Create: `src/lib/server/fleet-balancer.ts`

**Interfaces:**
- Consumes: Raw email addresses and lead objects.
- Produces:
  ```ts
  export type EspProvider = 'google' | 'microsoft' | 'yahoo' | 'corporate'
  export function categorizeDomain(emailOrDomain: string): EspProvider
  export interface BalancedLead<T = unknown> {
    lead: T
    email: string
    espProvider: EspProvider
    queueOrder: number
  }
  export function interleaveLeads<T extends { id: string; email: string }>(
    leads: T[],
    targetQuota?: number
  ): BalancedLead<T>[]
  ```

- [ ] **Step 1: Write failing tests in `fleet-balancer.test.ts`**
  Cover domain categorization for standard and custom domains, bucket distribution, round-robin ordering, and handling of skewed or empty buckets.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-balancer.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/server/fleet-balancer.ts`**
  Implement `categorizeDomain` with comprehensive provider domain lookups and `interleaveLeads` with round-robin queue ordering.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-balancer.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/server/fleet-balancer.ts src/lib/server/fleet-balancer.test.ts
  git commit -m "feat(fleet): implement ESP smart balancer and domain interleaver"
  ```

---

### Task 3: AI Dynamic Infill Personalization (`fleet-ai-infill.ts`)

**Files:**
- Create: `src/lib/server/fleet-ai-infill.test.ts`
- Create: `src/lib/server/fleet-ai-infill.ts`

**Interfaces:**
- Consumes: HTML template string, lead attributes (`firstName`, `company`, `jobTitle`), fallback text, and optional AI inference callback.
- Produces:
  ```ts
  export interface InfillContext {
    lead: { firstName?: string; lastName?: string; company?: string; jobTitle?: string; email?: string }
    persona?: { displayName?: string; title?: string; signatureHtml?: string }
    aiPrompt?: string
    aiFallbackText?: string
    aiGenerator?: (prompt: string, context: Record<string, string>) => Promise<string>
  }
  export async function renderMissionHtml(html: string, context: InfillContext): Promise<string>
  ```

- [ ] **Step 1: Write failing tests in `fleet-ai-infill.test.ts`**
  Cover standard tag replacement (`{{firstName}}`, `{{company}}`, `{{signature}}`), `{{ai_intro}}` generation when generator returns text, 3-second timeout protection falling back to `aiFallbackText`, generator failure fallback, and HTML preservation.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-ai-infill.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/server/fleet-ai-infill.ts`**
  Implement regex tag interpolation and async AI generator with `AbortSignal` / `Promise.race` timeout guard.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-ai-infill.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/server/fleet-ai-infill.ts src/lib/server/fleet-ai-infill.test.ts
  git commit -m "feat(fleet): implement AI dynamic infill engine with timeout fallback"
  ```

---

### Task 4: Mission Service & Deliverability Metrics (`fleet-mission-service.ts`)

**Files:**
- Create: `src/lib/server/fleet-mission-service.test.ts`
- Create: `src/lib/server/fleet-mission-service.ts`

**Interfaces:**
- Consumes: Supabase database client, `fleet-balancer`, and `fleet-ai-infill`.
- Produces:
  ```ts
  export interface MissionMetrics {
    sent: number
    delivered: number
    bounced: number
    complaints: number
    deliverabilityRate: number
    bounceRate: number
    complaintRate: number
    estimatedInboxing: number
  }
  export function calculateMissionMetrics(sent: number, bounced: number, complaints: number): MissionMetrics
  export function isAuditWindowElapsed(auditStartedAt: string | Date, cooldownMinutes?: number, now?: Date): boolean
  ```

- [ ] **Step 1: Write failing tests in `fleet-mission-service.test.ts`**
  Test deliverability metrics calculation (bounce rate %, complaint rate %, estimated inboxing score clamping), audit window elapsed checks (15 minutes threshold), and status transition checks.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-mission-service.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/server/fleet-mission-service.ts`**
  Implement metrics logic, audit timer checks, and Supabase database helper methods.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-mission-service.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/server/fleet-mission-service.ts src/lib/server/fleet-mission-service.test.ts
  git commit -m "feat(fleet): implement mission metrics and lifecycle service"
  ```

---

### Task 5: Telegram Mission Scorecard Integration (`telegram-bot.ts`)

**Files:**
- Modify: `src/lib/server/telegram-bot.ts`
- Modify: `src/lib/server/telegram-bot.test.ts`

**Interfaces:**
- Consumes: `MissionMetrics`, mission metadata, persona info, ESP provider distribution.
- Produces:
  ```ts
  export function formatMissionScorecard(options: {
    missionTitle: string
    dotName: string
    dotEmail: string
    targetCount: number
    metrics: MissionMetrics
    espBreakdown?: Record<string, number>
    dashboardBaseUrl?: string
  }): { message: string; replyMarkup: unknown }
  ```

- [ ] **Step 1: Write failing tests in `telegram-bot.test.ts`**
  Add unit tests validating the HTML output of `formatMissionScorecard` (all metrics present, progress bars formatted, inline action buttons configured).

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/telegram-bot.test.ts`
  Expected: FAIL (method not found).

- [ ] **Step 3: Implement `formatMissionScorecard` in `src/lib/server/telegram-bot.ts`**
  Format clean Telegram HTML message and inline keyboard markup.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/telegram-bot.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/server/telegram-bot.ts src/lib/server/telegram-bot.test.ts
  git commit -m "feat(telegram): add post-mission deliverability scorecard formatting"
  ```

---

### Task 6: Mission API Endpoints & Audit Cron Route

**Files:**
- Create: `src/app/api/fleet/missions/route.ts`
- Create: `src/app/api/fleet/missions/[id]/route.ts`
- Create: `src/app/api/fleet/missions/test-send/route.ts`
- Create: `src/app/api/cron/audit-missions/route.ts`

**Interfaces:**
- GET `/api/fleet/missions`: Query missions, optional `?dotId=...`.
- POST `/api/fleet/missions`: Create mission, carve out leads from master pool, and balance them.
- GET `/api/fleet/missions/[id]`: Retrieve mission details and lead progress.
- PATCH `/api/fleet/missions/[id]`: Update status (`running`, `paused`, etc.).
- POST `/api/fleet/missions/test-send`: Sends preview email to test recipient.
- GET/POST `/api/cron/audit-missions`: Runs 15-minute audit sweep, finalizes completed missions, and sends Telegram alerts.

- [ ] **Step 1: Implement `src/app/api/fleet/missions/route.ts`**
  Handle GET (list missions) and POST (create mission and slice leads).

- [ ] **Step 2: Implement `src/app/api/fleet/missions/[id]/route.ts`**
  Handle GET and PATCH for status modifications.

- [ ] **Step 3: Implement `src/app/api/fleet/missions/test-send/route.ts`**
  Validate test recipient email, render sample lead infill, and dispatch test email via Dot mailbox SMTP.

- [ ] **Step 4: Implement `src/app/api/cron/audit-missions/route.ts`**
  Execute audit sweep and trigger Telegram scorecard.

- [ ] **Step 5: Typecheck & Commit**
  Run: `npx tsc --noEmit`
  ```bash
  git add src/app/api/fleet/missions/ src/app/api/cron/audit-missions/
  git commit -m "feat(api): add fleet missions CRUD, test-send, and audit cron routes"
  ```

---

### Task 7: Mission Drawer UI Component (`MissionDrawer.tsx`)

**Files:**
- Create: `src/components/agents/MissionDrawer.tsx`

**Interfaces:**
- Consumes: Dot persona object, open state callback, onLaunch callback.
- Produces: Slide-over drawer with:
  1. Content tab: Subject, HTML editor, live visual preview toggle, merge tag chips (`{{firstName}}`, `{{company}}`, `{{ai_intro}}`, `{{signature}}`).
  2. AI Personalization tab: AI prompt input and fallback sentence input.
  3. Leads & ESP Mix tab: Quota slider (10–500) and ESP breakdown meter.
  4. Test Send tab: Email input and test send button.
  5. Action footer: "Launch Mission" primary CTA.

- [ ] **Step 1: Implement `src/components/agents/MissionDrawer.tsx`**
  Create accessible, responsive React 19 component matching Conduit design system styling (`lucide-react`, Tailwind CSS).

- [ ] **Step 2: Run typecheck**
  Run: `npx tsc --noEmit`
  Expected: PASS.

- [ ] **Step 3: Commit**
  ```bash
  git add src/components/agents/MissionDrawer.tsx
  git commit -m "feat(ui): create MissionDrawer component with HTML editor and live preview"
  ```

---

### Task 8: Integrate Mission Drawer and Status Badges in `FleetPanel.tsx`

**Files:**
- Modify: `src/components/agents/FleetPanel.tsx`

**Interfaces:**
- Consumes: `MissionDrawer`, `/api/fleet/missions` status per agent.
- Produces:
  - "Configure Mission" action button on Dot cards.
  - Live mission badge under Dot:
    - 🟢 Active: `"{missionTitle}" (45/100 • 98% health)`
    - 🟡 Auditing: `Auditing (100/100 sent)`
    - ⚪ Idle: `No active mission`

- [ ] **Step 1: Modify `src/components/agents/FleetPanel.tsx`**
  Integrate `MissionDrawer`, fetch active mission per agent, and display badges in table and mobile views.

- [ ] **Step 2: Run typecheck**
  Run: `npx tsc --noEmit`
  Expected: PASS.

- [ ] **Step 3: Run all server tests**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/*.test.ts`
  Expected: PASS.

- [ ] **Step 4: Commit**
  ```bash
  git add src/components/agents/FleetPanel.tsx
  git commit -m "feat(ui): integrate Mission Drawer and live mission badges in FleetPanel"
  ```

---

### Task 9: Deployment Script Update, Server Migration & Verification

**Files:**
- Modify: `scripts/opendots/deploy.sh`

**Interfaces:**
- Consumes: Added files list and migration files.
- Produces: Safe deployment to `gateways-global-mail`.

- [ ] **Step 1: Update `scripts/opendots/deploy.sh`**
  Add `supabase/migrations/20261005_fleet_missions.sql` to migrations execution and add new files to `ADDED` array:
  - `src/lib/server/fleet-balancer.ts`
  - `src/lib/server/fleet-ai-infill.ts`
  - `src/lib/server/fleet-mission-service.ts`
  - `src/app/api/fleet/missions/route.ts`
  - `src/app/api/fleet/missions/[id]/route.ts`
  - `src/app/api/fleet/missions/test-send/route.ts`
  - `src/app/api/cron/audit-missions/route.ts`
  - `src/components/agents/MissionDrawer.tsx`

- [ ] **Step 2: Apply migration to live Supabase database via SSH**
  ```bash
  ssh gateways-global-mail "cd /opt/supabase && docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q" < supabase/migrations/20261005_fleet_missions.sql
  ```

- [ ] **Step 3: Run full local test suite & build check**
  Run: `npx --node-options="--conditions=react-server" tsx --test src/lib/server/*.test.ts`
  Run: `npx tsc --noEmit`

- [ ] **Step 4: Deploy and verify live service**
  Run deployment and verify HTTP 200 on `/agents` and `/api/fleet`.
