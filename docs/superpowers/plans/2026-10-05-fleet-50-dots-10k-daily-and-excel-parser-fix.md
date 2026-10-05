# Fleet Scaling (50 Dots / 10,000 Daily Emails) & Excel Lead Parser Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 1k vs 21,648 leads Excel parser bug, and provision 50 personas/mailboxes across 3 domains with 10,000 daily email capacity, autonomous pacing, reputation guardrails, and single-click fleet dispatch.

**Architecture:**
1. Excel Parser Enhancement: Update SheetJS parsing in `csv-importer.ts` to skip rows marked `hidden: true` by Excel filters, filter phantom empty rows, support multi-sheet workbooks, and allow the operator to allocate a specific quota (e.g. exactly 1,000 leads) in `MissionDrawer.tsx`.
2. Mailcow Provisioning & Fleet Sync: Scale from 16 to 50 active mailboxes across `gateways.global`, `getgatewaysglobal.com`, and `getgatewaysglobal.net` via Mailcow API, registering them in Supabase `mailboxes` (cap: 200/day) and linking each 1:1 to a Dot persona in `fleet_agents`.
3. 10,000/Day Pacing & Fleet Dispatch: Tune fleet pacing in `fleet-service.ts` (50 Dots × 200/day = 10,000 emails/day; 20 emails/hour per Dot with ±25% jitter), add bulk "Hit Go" fleet launch capability in `FleetPanel.tsx`, and enforce automatic reputation circuit breakers (<2% bounce rate).

**Tech Stack:** Next.js 14, TypeScript, SheetJS (`xlsx`), Mailcow Docker API, PostgreSQL (Supabase), TailwindCSS.

**Spec / Requirements:**
- "I uploaded an excel sheet of 1k leads and this tab is showing 21648 leads. please fix this. i think its a bug."
- "create 50 emails/aliases to somehow fulfill 10000 per day emails to be sent. all these to be assigned to individual dots. Once I hiot go all the dots should start performing accordingly and maintain reputation."

## Global Constraints
- Target Volume: 10,000 emails/day delivered smoothly over 10 daylight hours.
- Active Dots: 50 distinct personas mapped 1:1 to Mailcow mailboxes.
- Mailbox Allocation: ~18 on `gateways.global`, ~16 on `getgatewaysglobal.com`, ~16 on `getgatewaysglobal.net`.
- Pacing: 200 emails/dot/day = 20 emails/hour/dot = ~180s interval with ±25% jitter.
- Deliverability Reputation: Strict syntax preflight, deduplication, bounce circuit breaker (<2.0%), daytime timezone windows.
- Preservation: Do not overwrite uncommitted server deliverability recovery files.

---

### Task 1: Fix Excel Parser for Hidden Rows and Multi-Sheet Workbooks

**Files:**
- Modify: `src/lib/csv-importer.ts`
- Test: `src/lib/csv-importer.test.ts`

**Interfaces:**
- Consumes: SheetJS `XLSX.read`, `sheet['!rows']`, `sheet['!ref']`
- Produces: `parseWorkbook(buffer: ArrayBuffer, options?: { sheetIndex?: number; sheetName?: string; skipHidden?: boolean }): ParseResult & { sheetNames: string[]; activeSheet: string }`

- [ ] **Step 1: Write the failing unit tests for hidden rows and multi-sheet parsing**

In `src/lib/csv-importer.test.ts`, add tests verifying:
1. When rows have `hidden: true` (as created by Excel table filters), `parseWorkbook` skips those rows.
2. When a workbook has multiple sheets, `parseWorkbook` extracts the target sheet or auto-selects the sheet with email headers.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: FAIL on hidden row filtering test.

- [ ] **Step 3: Update `parseWorkbook` in `src/lib/csv-importer.ts`**

Update `parseWorkbook`:
1. Inspect `sheet['!rows']`: for each row index `r`, if `sheet['!rows']?.[r]?.hidden === true`, exclude it from parsed rows.
2. Return sheet metadata: `sheetNames: workbook.SheetNames`.
3. Filter out phantom trailing rows where all values are empty or only whitespace.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/csv-importer.ts src/lib/csv-importer.test.ts
git commit -m "fix(csv-importer): filter excel hidden rows and support multi-sheet workbooks"
```

---

### Task 2: Mission Drawer Lead Quota Allocation & State Reset

**Files:**
- Modify: `src/components/agents/MissionDrawer.tsx`

**Interfaces:**
- Consumes: `parseWorkbook`, `agent`, `targetQuota`
- Produces: Target lead allocation slider/input when uploading files; reset on agent change; slice uploaded leads to allocated count.

- [ ] **Step 1: Add drawer state reset on agent change / open**

In `MissionDrawer.tsx`:
Add `useEffect(() => { setLeadFile(null); setLeadParseResult(null); setLeadAuditError(null); ... }, [agent?.id, isOpen])` so closing the drawer or switching Dots never leaves stale 20k upload data.

- [ ] **Step 2: Add Target Quota Allocation input to Tab 3 for Uploaded Files**

In Tab 3 ("Upload Lead List"):
Add a "Leads to Allocate to this Sprint" input / slider (defaulting to min(1000, validLeads), with quick-select pills: "500", "1,000", "2,500", "All").

- [ ] **Step 3: Slice uploaded leads to target quota upon mission launch**

In `handleLaunchMission`:
Ensure `uploadedLeads` takes `leadParseResult.contacts.filter(c => c.status === 'valid').slice(0, targetQuota)`.

- [ ] **Step 4: Verify type-check**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/agents/MissionDrawer.tsx
git commit -m "feat(mission-drawer): add lead quota allocation slider and drawer state reset"
```

---

### Task 3: Provision 50 Personas/Mailboxes in Mailcow & Supabase

**Files:**
- Create: `scripts/fleet/provision-50-mailboxes.mjs`

**Interfaces:**
- Consumes: Mailcow API (`https://127.0.0.1:8443/api/v1/add/mailbox`), Supabase `mailboxes` and `fleet_agents` tables.
- Produces: 50 active mailboxes across 3 domains (34 new + 16 existing) mapped 1:1 to Dot personas with 200 daily limits.

- [ ] **Step 1: Write provisioning script**

Create `scripts/fleet/provision-50-mailboxes.mjs` that:
1. Increases domain limits on Mailcow for `getgatewaysglobal.com` and `getgatewaysglobal.net` to 50.
2. Defines 50 personas across the 3 domains (18 on `gateways.global`, 16 on `getgatewaysglobal.com`, 16 on `getgatewaysglobal.net`).
3. Uses Mailcow API to create any mailboxes that don't already exist.
4. Inserts/updates `mailboxes` table with status 'active', daily_limit 200.
5. Inserts/updates `fleet_agents` table with unique `dot_id`, `display_name`, `title`, and `is_active: true`.

- [ ] **Step 2: Execute provisioning script on server**

Run script on `gateways-global-mail`. Verify 50 mailboxes in Mailcow, 50 in `mailboxes`, and 50 in `fleet_agents`.

- [ ] **Step 3: Commit**

```bash
git add scripts/fleet/provision-50-mailboxes.mjs
git commit -m "feat(fleet): add automated provisioning script for 50 mailboxes and personas"
```

---

### Task 4: 10,000 Daily Emails Fleet Pacing, "Hit Go" Trigger & Reputation Protection

**Files:**
- Modify: `src/lib/server/fleet-service.ts`
- Modify: `src/components/agents/FleetPanel.tsx`
- Modify: `src/app/api/fleet/route.ts`

**Interfaces:**
- Consumes: 50 active Dots, `calculatePacedDelays`
- Produces: 10,000/day pacing, bulk "Hit Go" fleet sprint launch endpoint, live pulse badges and running count.

- [ ] **Step 1: Update fleet pacing defaults and capacity metrics**

In `fleet-service.ts`:
Configure default `targetDailyVolume: 10000` across 50 active dots (200/day per dot, 20/hr, 180s delay with ±25% jitter).
Add bounce rate throttle: if a Dot's bounce rate exceeds 2.0%, pause or scale back by 50%.

- [ ] **Step 2: Add bulk "Hit Go" fleet launch API and UI**

In `src/app/api/fleet/route.ts`:
Add `POST /api/fleet/launch-all` to start outreach missions across all active Dots simultaneously.
In `FleetPanel.tsx`:
Add a primary "Hit Go (Launch All 50 Dots)" button with confirmation modal, showing:
- Active Dots: 50
- Daily Capacity: 10,000 emails/day
- Pacing: 1 email every ~3 minutes per Dot, smoothed with jitter.

- [ ] **Step 3: Add running indicators and learning status**

In `FleetPanel.tsx`:
Add header metric: "Dots Running: X of 50".
Add pulse indicators (🟢 Running, 🟡 Pacing / Standby, ⚪ Paused).
Add continuous learning badge on active Dots.

- [ ] **Step 4: Verify type checks and test suites**

Run: `npx tsc --noEmit`
Run: `npx tsx --test src/lib/server/fleet-service.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/server/fleet-service.ts src/components/agents/FleetPanel.tsx src/app/api/fleet/route.ts
git commit -m "feat(fleet): 10,000 daily volume pacing, bulk fleet dispatch, and reputation guardrails"
```

---

### Task 5: Deploy & Full System Verification

**Files:**
- Modify: `scripts/opendots/deploy.sh` (ensure all updated files are registered)

- [ ] **Step 1: Update `deploy.sh` ADDED/MODIFIED list**
- [ ] **Step 2: Run deploy script**
- [ ] **Step 3: Verify 50 Dots live on `https://mail.gateways.global/agents`**
- [ ] **Step 4: Verify Excel lead upload and quota allocation**
