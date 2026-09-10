# Email Blasting Engine & Award-Winning Dashboard Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform `gateways.global` into a world-class cold email deliverability and blast command center, introducing a full-featured Campaign & Blasting Suite (CSV lead parsing, spintax & variable templating, fleet capacity assignment, throttled dispatch, and emergency controls) alongside an award-winning glassmorphic, fully responsive design system.

**Architecture:** Hybrid state architecture where Supabase (`campaigns`, `blast_queue`, `mailboxes`) holds persistent audit trails and recipient statuses, while `/api/campaigns/blast` triggers n8n orchestration webhooks. The frontend uses Next.js 16 App Router, Zustand reactive state, GSAP staggered micro-animations, Recharts telemetry, and `liquid-glass-react`.

**Tech Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS v4, GSAP 3, Zustand 5, Recharts 3, Lucide React, Supabase JS.

**Spec:** `docs/superpowers/specs/2026-09-11-email-blasting-and-dashboard-overhaul-design.md`

## Global Constraints

- Domain default is `gateways.global`.
- Dashboard does not touch Mailcow directly; all sending requests route through Supabase and internal Next.js API routes forwarding to `N8N_GO_LIVE_WEBHOOK`.
- Responsive layout must support mobile (< 768px), tablet (768px–1024px), and desktop (>= 1024px) without horizontal clipping.
- Every blast workflow must enforce fleet quota limits and support an instant Emergency Halt.
- When Supabase/n8n are in local dev or offline, fallback to high-fidelity simulated streaming.

---

### Task 1: Spintax & CSV Parser Utilities and Core Campaign Types

**Files:**
- Create: `src/lib/blast-utils.ts`
- Create: `src/lib/blast-utils.test.ts` (or standalone node test runner)
- Modify: `src/lib/campaign-store.ts`

**Interfaces:**
- `parseCsvLeads(rawCsv: string): { headers: string[]; leads: Array<Record<string, string>>; invalidCount: number }`
- `resolveSpintax(template: string): string`
- `interpolateVariables(template: string, data: Record<string, string>): string`
- `Campaign`: `{ id: string; name: string; domain: string; subject: string; bodyTemplate: string; status: 'draft' | 'running' | 'paused' | 'completed'; totalLeads: number; sentCount: number; deliveredCount: number; openedCount: number; repliedCount: number; bouncedCount: number; throttling: { minDelaySeconds: number; maxDelaySeconds: number; maxPerHour: number; selectedMailboxes: string[] }; createdAt: string; }`

- [ ] **Step 1: Write blast utility functions in `src/lib/blast-utils.ts`**
  Implement `parseCsvLeads`, `resolveSpintax`, `interpolateVariables`, and email regex validation.
- [ ] **Step 2: Add validation test script to verify CSV parsing and spintax spinning**
  Test edge cases: nested spintax `{Hi|{Hello|Hey}}`, missing variables `{{not_found}}` falling back gracefully, and empty rows.
- [ ] **Step 3: Update `src/lib/campaign-store.ts` with Campaign models, active campaign tracking, and blast actions**
  Add `campaigns: Campaign[]`, `activeCampaignId: string | null`, `createCampaign()`, `pauseCampaign()`, `resumeCampaign()`, and simulated live progress ticker.
- [ ] **Step 4: Commit**
  `git add src/lib/blast-utils.ts src/lib/campaign-store.ts; git commit -m "feat: add blast utilities and campaign store models"`

---

### Task 2: Internal API Route for Blast Dispatch & Webhook Relay

**Files:**
- Create: `src/app/api/campaigns/blast/route.ts`
- Modify: `src/lib/supabase.ts`

**Interfaces:**
- Consumes: `N8N_GO_LIVE_WEBHOOK` environment variable.
- Produces: `POST /api/campaigns/blast` returning `{ ok: boolean; campaignId: string; status: string }`.

- [ ] **Step 1: Create `src/app/api/campaigns/blast/route.ts`**
  Accept `{ campaignId, action, domain }`. Validate request parameters, communicate with `N8N_GO_LIVE_WEBHOOK` when present, or gracefully return simulation OK.
- [ ] **Step 2: Add Supabase campaign and queue query helpers in `src/lib/supabase.ts`**
  Implement `fetchCampaigns(domain: string)`, `insertCampaign(campaignData)`, and `insertBlastQueue(leads)`.
- [ ] **Step 3: Verify API route build and compile**
  Run `npm run build` to verify route typing.
- [ ] **Step 4: Commit**
  `git add src/app/api/campaigns/blast/route.ts src/lib/supabase.ts; git commit -m "feat: add campaign blast API route and Supabase helpers"`

---

### Task 3: Responsive Navigation System & Mobile Drawer

**Files:**
- Modify: `src/components/layout/Sidebar.tsx`
- Modify: `src/components/layout/Topbar.tsx`
- Modify: `src/app/layout.tsx`

**Interfaces:**
- Sidebar navigation links: `Overview` (`/`), `Campaigns & Blasting` (`/campaigns`), `Mailbox Fleet` (`/manage`).
- Mobile hamburger trigger in `Topbar.tsx` opening the slide-over drawer on screens < 1024px.
- Main layout content adjusts from `pl-0` on mobile to `lg:pl-[240px]` on desktop.

- [ ] **Step 1: Update `src/components/layout/Sidebar.tsx`**
  Add Campaigns link with `Send` or `Megaphone` icon, highlight active state, add emergency stop button.
- [ ] **Step 2: Update `src/components/layout/Topbar.tsx`**
  Add mobile hamburger button (`Menu`), domain selector badge, live dispatch indicator, and quick "New Blast" CTA.
- [ ] **Step 3: Update `src/app/layout.tsx`**
  Change hardcoded `pl-[240px]` to `lg:pl-[240px] pl-0` to eliminate horizontal scrollbar on mobile.
- [ ] **Step 4: Commit**
  `git add src/components/layout/Sidebar.tsx src/components/layout/Topbar.tsx src/app/layout.tsx; git commit -m "feat: implement responsive mobile drawer and updated navigation"`

---

### Task 4: Overview Telemetry Upgrades & Live Blast Banner

**Files:**
- Create: `src/components/dashboard/ActiveBlastBanner.tsx`
- Create: `src/components/dashboard/LiveStreamFeed.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/components/dashboard/PipelineStrip.tsx`

**Interfaces:**
- `ActiveBlastBanner`: Displays progress bar, speed (msgs/min), time remaining, and Pause/Halt controls for currently running campaigns.
- `LiveStreamFeed`: Animated terminal-style or card feed displaying live sending events (`sent`, `opened`, `delivered`).

- [ ] **Step 1: Implement `src/components/dashboard/ActiveBlastBanner.tsx`**
  Hook into `useCampaignStore` to display running blast metrics, animated progress meter, and emergency pause button.
- [ ] **Step 2: Implement `src/components/dashboard/LiveStreamFeed.tsx`**
  Real-time stream component showing simulated or live webhook dispatches with sender tags and timestamps.
- [ ] **Step 3: Integrate into `src/app/page.tsx`**
  Mount `ActiveBlastBanner` and `LiveStreamFeed` with GSAP entrance hooks.
- [ ] **Step 4: Commit**
  `git add src/components/dashboard/ActiveBlastBanner.tsx src/components/dashboard/LiveStreamFeed.tsx src/app/page.tsx src/components/dashboard/PipelineStrip.tsx; git commit -m "feat: add active blast telemetry banner and live activity feed"`

---

### Task 5: Blast Studio Wizard Suite

**Files:**
- Create: `src/components/campaigns/BlastStudioModal.tsx`
- Create: `src/components/campaigns/AudienceStep.tsx`
- Create: `src/components/campaigns/MessageTemplateStep.tsx`
- Create: `src/components/campaigns/MailboxThrottlingStep.tsx`
- Create: `src/components/campaigns/BlastLaunchSummary.tsx`

**Interfaces:**
- `BlastStudioModal`: 4-step wizard modal for building and triggering campaigns.
  - Step 1: Campaign title + CSV lead upload & validation.
  - Step 2: Subject line + Email body + dynamic variables + spintax live tester.
  - Step 3: Sender mailbox fleet selection + throttle delays + instant test send.
  - Step 4: Pre-flight check & "Fire Blast" execution.

- [ ] **Step 1: Build `AudienceStep.tsx`**
  CSV drag-and-drop file input + text paste area, header selector, and validation count preview.
- [ ] **Step 2: Build `MessageTemplateStep.tsx`**
  Subject & body inputs, clickable variable chips (`{{firstName}}`, `{{company}}`), and interactive "Test Spintax" spin button.
- [ ] **Step 3: Build `MailboxThrottlingStep.tsx`**
  Mailbox checkboxes with health badges, aggregate quota calculator, jitter delay slider, and "Send Test Email" input.
- [ ] **Step 4: Build `BlastLaunchSummary.tsx` and assemble `BlastStudioModal.tsx`**
  Full review state with deliverability confidence meter and launch trigger.
- [ ] **Step 5: Commit**
  `git add src/components/campaigns/*; git commit -m "feat: implement 4-step blast studio wizard"`

---

### Task 6: Dedicated Campaigns Page (`/campaigns`)

**Files:**
- Create: `src/app/campaigns/page.tsx`
- Create: `src/components/campaigns/CampaignCard.tsx`
- Create: `src/components/campaigns/CampaignsHeader.tsx`

**Interfaces:**
- Route: `/campaigns`
- Filterable tabs: `All`, `Active`, `Drafts`, `Completed`.
- Action: "Launch New Blast" button triggering `BlastStudioModal`.

- [ ] **Step 1: Create `CampaignCard.tsx`**
  Display campaign status badge, recipient progress bar, delivery / open / reply stats, and action dropdown (Pause, Resume, View Details).
- [ ] **Step 2: Create `src/app/campaigns/page.tsx`**
  Tabbed filter bar, metric cards (Active Blasts, Dispatched Today, Overall Deliverability), and empty state when no campaigns exist.
- [ ] **Step 3: Connect with `useCampaignStore`**
  Ensure newly created campaigns appear instantly in the list and can be controlled in real time.
- [ ] **Step 4: Commit**
  `git add src/app/campaigns/page.tsx src/components/campaigns/CampaignCard.tsx src/components/campaigns/CampaignsHeader.tsx; git commit -m "feat: add campaigns hub and campaign card components"`

---

### Task 7: Mailbox Fleet Management Overhaul (`/manage`)

**Files:**
- Create: `src/components/manage/ConnectMailboxModal.tsx`
- Modify: `src/app/manage/page.tsx`
- Modify: `src/components/dashboard/ManageTable.tsx`

**Interfaces:**
- "Connect Mailbox" opens `ConnectMailboxModal` with Google Workspace, Microsoft 365, or Custom SMTP presets.
- Row actions dropdown in `ManageTable.tsx`: "Pause Warmup", "Edit Daily Limit", "Test Connection".
- Add anchor `#health` on `/manage` to fix sidebar link target.

- [ ] **Step 1: Create `ConnectMailboxModal.tsx`**
  Dialog with provider selection, email address input, daily sending limit, and credential inputs.
- [ ] **Step 2: Connect row actions in `ManageTable.tsx`**
  Implement dropdown menu for each mailbox (Pause/Resume, Test Connection, Delete).
- [ ] **Step 3: Add health anchor and DNS status refresh trigger on `/manage`**
  Add `id="health"` and refresh button with simulated nameserver probe.
- [ ] **Step 4: Commit**
  `git add src/components/manage/ConnectMailboxModal.tsx src/app/manage/page.tsx src/components/dashboard/ManageTable.tsx; git commit -m "feat: complete mailbox connection modal and table actions"`

---

### Task 8: Full Build Verification, Visual Polish, & Final Walkthrough

**Files:**
- Modify: `src/styles/glass.css`
- Modify: `src/app/globals.css`
- Create: `walkthrough.md`

- [ ] **Step 1: Visual polish & glass styling adjustments**
  Enhance border highlights, liquid glass refraction parameters, and dark mode contrast tokens.
- [ ] **Step 2: Production build verification**
  Run `npm run build` in `conduit-dashboard` and ensure 0 TypeScript or lint errors.
- [ ] **Step 3: Verify simulated end-to-end blast run**
  Verify opening the Blast Studio, uploading a sample list, configuring spintax, firing a blast, watching the Active Blast Banner on Overview, and pausing/resuming.
- [ ] **Step 4: Final commit**
  `git add .; git commit -m "feat: complete email blasting engine and award-winning dashboard overhaul"`
