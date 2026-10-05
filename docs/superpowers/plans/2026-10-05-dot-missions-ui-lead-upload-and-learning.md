# Dot Missions UI Polish, In-Drawer Lead Upload, & Continuous Learning Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix UI contrast and table clipping across Dot Missions & Fleet Panel, add in-drawer lead file upload with full preflight hygiene audit, show live running Dot counts on the dashboard, and implement a continuous learning feedback loop so Dots learn from replies and improve over time.

**Architecture:**
1. **MissionDrawer UI & Contrast:** Overhaul all 4 existing tabs + new Lead Upload tab with polished dark-mode palette (`bg-slate-900`/`bg-slate-950`, `border-slate-800`, `text-slate-100`, high-contrast syntax merge tags, dark code editor, and clean form inputs).
2. **In-Drawer Lead Upload with Full Scrutiny:** Embed list upload directly in `MissionDrawer.tsx` leveraging `parseLeadFile`, syntax regex validation, deduplication, typo domain check (`checkTypoDomain`), MX record verification (`checkDomainMailAcceptance`), and suppression list check (`filterSuppressed`). Provide hygiene KPI cards, cleaned Excel download, and direct mission lead allocation.
3. **Fleet Table Responsiveness & Running Dot KPIs:** Fix `FleetPanel.tsx` table truncation (`overflow-x-auto`, `min-w-[960px]`, `whitespace-nowrap`, unclipped Action column with Pause/Resume and Mission buttons), fix `Warmup & Cap` wrapping, and prominently display **Running Dots Count** and active mission progress across the dashboard.
4. **Continuous Learning for Dots:** Implement `src/lib/server/fleet-learning.ts` to accumulate insights, positive value-prop hooks, and objection learnings from replies (`reply-scanner.ts`), inject learned knowledge into `fleet-ai-infill.ts`, and display the Dot's learning level and insights in `MissionDrawer.tsx`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Lucide React, Supabase PostgreSQL, Node.js test runner (`tsx --test`).

---

## Global Constraints

- Preserve existing mission creation API (`/api/fleet/missions`) and balancer logic (`fleet-balancer.ts`).
- Preflight lead audit must apply exact same hygiene rules as `CsvUploadModal.tsx` (syntax, dedup, typo domain, MX, suppression).
- All new server functions must be covered by automated unit tests in `src/lib/server/*.test.ts`.
- Dark theme must be consistent across all inputs, modals, cards, and tables.
- Shipped files must be updated in `scripts/opendots/deploy.sh` for production deployment.

---

### Task 1: Continuous Learning Engine for Dots (`fleet-learning.ts`)

**Files:**
- Create: `src/lib/server/fleet-learning.ts`
- Test: `src/lib/server/fleet-learning.test.ts`
- Modify: `src/lib/server/fleet-ai-infill.ts`

**Interfaces:**
- Produces: `DotLearningProfile`, `extractLearningsFromReplies()`, `formatLearningsPromptContext()`, `updateDotLearnings()`
- Consumes: `fleet-ai-infill.ts` infill renderer context

- [ ] **Step 1: Write the failing unit test for `fleet-learning.test.ts`**
  - Verify initialization of default Dot learning profile.
  - Verify recording positive replies updates positive hooks and raises learning level.
  - Verify recording objections updates objection guidance (e.g. "Avoid aggressive pitch; lead with technical case study").
  - Verify formatting learning context into system prompt instructions.

- [ ] **Step 2: Run test to confirm it fails**
  - Run `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-learning.test.ts`

- [ ] **Step 3: Implement `src/lib/server/fleet-learning.ts`**
  - Define `DotLearningProfile`:
    - `dotId: string`
    - `learningLevel: number` (1 to 5)
    - `insightsCount: number`
    - `topPositiveHooks: string[]`
    - `objectionAvoidancePatterns: string[]`
    - `bestSendingWindows: string[]`
    - `summaryText: string`
  - Implement functions to update profile and generate prompt snippets for LLM infill.

- [ ] **Step 4: Connect continuous learning into `src/lib/server/fleet-ai-infill.ts`**
  - Allow `InfillContext` to accept `learningProfile?: DotLearningProfile`.
  - When present, append learned guidelines into `aiPrompt` so AI infill automatically applies past learnings.

- [ ] **Step 5: Run tests and verify all pass**
  - Run `npx --node-options="--conditions=react-server" tsx --test src/lib/server/fleet-learning.test.ts src/lib/server/fleet-ai-infill.test.ts`

---

### Task 2: Mission Drawer Dark Theme & Color Coding Polish

**Files:**
- Modify: `src/components/agents/MissionDrawer.tsx`

**Interfaces:**
- Produces: Dark-mode styling for all tabs, high-contrast inputs, code editor styling, distinct syntax merge tag chips.

- [ ] **Step 1: Update MissionDrawer root and form elements**
  - Ensure drawer container is `bg-slate-950 text-slate-100 border-l border-slate-800`.
  - Mission Title & Subject Line inputs: `bg-slate-900 border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500`.
  - Tab navigation bar: high-contrast active tab indicator (`text-indigo-400 border-indigo-500 bg-indigo-950/30`), inactive `text-slate-400 hover:text-slate-200`.

- [ ] **Step 2: Color-code syntax merge tags**
  - Group tags by semantic color:
    - Prospect tags (`{{firstName}}`, `{{company}}`, `{{jobTitle}}`): Emerald chip (`bg-emerald-950/60 text-emerald-300 border-emerald-800/80 hover:bg-emerald-900`).
    - Dynamic values (`{{date}}`, `{{amount}}`): Amber chip (`bg-amber-950/60 text-amber-300 border-amber-800/80 hover:bg-amber-900`).
    - AI infill (`{{ai_intro}}`): Indigo chip (`bg-indigo-950/60 text-indigo-300 border-indigo-800/80 hover:bg-indigo-900`).
    - Signatures (`{{signature}}`): Slate chip (`bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700`).

- [ ] **Step 3: Polish Code Editor & File Upload Banner**
  - File upload alert: dark indigo background (`bg-indigo-950/40 border-indigo-800/60 text-indigo-200`), bright white file name, clear "Reset default" link.
  - Textarea editor: dark IDE style (`bg-slate-950 font-mono text-emerald-400 border-slate-800 focus:border-indigo-500 text-xs leading-relaxed`).

- [ ] **Step 4: Polish AI Dynamic Infill & Leads & ESP Mix tabs**
  - Tab 2 (AI): Dark cards with Dot Continuous Learning preview ("Dot Continuous Learning: Level 2 — 8 insights active").
  - Tab 3 (Leads & Quota): Dark distribution cards for Google, Microsoft, Yahoo, Corporate with bright count badges and clear percentage metrics.
  - Tab 4 (Test): Dark test send card with email client preview.
  - Footer: Dark footer (`bg-slate-950/95 border-t border-slate-800`) with sleek Cancel and Launch buttons.

---

### Task 3: In-Drawer Lead Upload with Full Preflight Scrutiny

**Files:**
- Modify: `src/components/agents/MissionDrawer.tsx`
- Modify: `src/app/api/fleet/missions/route.ts`

**Interfaces:**
- Produces: Direct lead file parsing, 6-card hygiene preflight audit in MissionDrawer, Excel export, and mission lead assignment.

- [ ] **Step 1: Add Lead Upload tab/section in `MissionDrawer.tsx`**
  - Add "Lead Source" option: **"From Database Pool"** vs **"Upload New Lead List"**.
  - When "Upload New Lead List" is selected:
    - Drag-and-drop / file picker for `.csv`, `.xlsx`, `.tsv`, `.txt`.
    - Uses `parseLeadFile` to extract headers and map columns (`email`, `firstName`, `lastName`, `company`, `jobTitle`).

- [ ] **Step 2: Implement full preflight hygiene audit**
  - Client-side syntax validation (`isValidEmailSyntax`).
  - In-file deduplication.
  - Server-side domain audit (calls `/api/leads/preflight` with distinct domains and emails, or client fallback with typo check if offline/unreachable).
  - Displays the 6 hygiene cards:
    - Valid Leads (Green)
    - Invalid Syntax (Rose)
    - Duplicates Stripped (Amber)
    - Likely Typo Domain (Amber)
    - No Mail Server (Rose)
    - Already Suppressed (Rose)

- [ ] **Step 3: Cleaned Excel export & Target Quota sync**
  - Button to "Download Cleaned Excel" (exports deliverable contacts).
  - Sync parsed valid lead count directly to mission `targetQuota`.

- [ ] **Step 4: Forward uploaded leads to mission creation API**
  - In `/api/fleet/missions`, if `uploadedLeads` are provided in the payload:
    - Upsert leads into `leads` table and link directly to `fleet_mission_leads` for this mission.

---

### Task 4: Fleet Table Responsiveness & Running Dot KPIs in `FleetPanel.tsx`

**Files:**
- Modify: `src/components/agents/FleetPanel.tsx`
- Modify: `src/app/agents/page.tsx`

**Interfaces:**
- Produces: Responsive non-clipped table, visible Pause/Resume and Mission action buttons, un-squished Warmup & Cap column, prominent Running Dots KPI.

- [ ] **Step 1: Fix table overflow and column min-widths in `FleetPanel.tsx`**
  - Container: `<div className="overflow-x-auto w-full">`
  - Table: `<table className="w-full text-left text-xs min-w-[1000px]">`
  - All headers and cells: `whitespace-nowrap`.
  - Fix `Warmup & Cap` column: `min-w-[160px] whitespace-nowrap`, format as `Day 1 • 13% of 150 cap` so text never squishes.
  - Fix `Action` column: `min-w-[170px] whitespace-nowrap px-4 py-3 text-right`, ensure both "Mission" and "Pause / Resume" buttons render with full labels and adequate hit areas.

- [ ] **Step 2: Add "Running Dots" KPI Card and Dashboard Metrics**
  - In `FleetPanel.tsx` KPI grid:
    - Count how many Dots currently have `missionsByDot[agent.dotId]?.status === 'running'`.
    - Add KPI card: **"Running Missions"** with green pulsing dot, active count (e.g. `2 Running`), and active lead volume.
  - In table:
    - For running missions, display an interactive pulse chip: `Jack's Sprint (24/100 sent • 24%)` with clickable drawer opener.

- [ ] **Step 3: Update `src/app/agents/page.tsx` tab badge**
  - Show running count on the Fleet tab pill: `Fleet (100+) [2 Running]`.

---

### Task 5: Verification, Deployment, & Smoke Testing

- [ ] **Step 1: Run TypeScript typecheck**
  - `npx tsc --noEmit` in `C:\Users\falcon\gateways-deploy`.
- [ ] **Step 2: Run automated test suites**
  - `npx --node-options="--conditions=react-server" tsx --test src/lib/server/*.test.ts`.
- [ ] **Step 3: Register any new files in `scripts/opendots/deploy.sh`**
  - Ensure `src/lib/server/fleet-learning.ts` is in `ADDED` array.
- [ ] **Step 4: Commit changes to `feat/opendots-conduit-bridge`**
- [ ] **Step 5: Deploy to `gateways-global-mail` using `deploy.sh`**
- [ ] **Step 6: Live verification via curl and service inspection**
