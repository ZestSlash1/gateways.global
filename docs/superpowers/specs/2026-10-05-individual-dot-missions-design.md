# Individual Dot Missions: Custom HTML, ESP Balancer & Deliverability Reporting

**Date:** 2026-10-05  
**Status:** Draft / Proposed  
**Author:** Antigravity Pairing Agent  

---

## 1. Overview & Business Rationale

The OpenDots Cold Outreach Fleet currently operates as a collective pool of personas sharing unified campaign runs. To maximize deliverability, engagement, and conversion, this system upgrades each Dot into an independent **Autonomous SDR (Sales Development Representative)**.

Each Dot can take on an individual **Mission**:
1. **Dedicated Pitch & HTML Content**: Custom email subject and HTML body, with live visual preview and personal signature.
2. **AI Dynamic Infill**: Optional `{{ai_intro}}` or hook that tailors 1–2 personalized sentences per recipient without breaking the HTML layout or styling.
3. **ESP Smart Balancer**: Automatically carves out a lead quota (e.g. 100 leads) from the central master pool and interleaves them across major email providers (Google, Microsoft, Yahoo, Corporate) to prevent spam velocity triggers.
4. **Post-Mission Telegram Scorecard**: Once the quota is delivered, the system audits bounce and spam signals and sends a complete deliverability scorecard directly to Telegram with quick-action buttons.

---

## 2. Goals & Non-Goals

### Goals
- **Per-Dot Customization**: Configure each Dot with its own subject, HTML template, and lead quota.
- **Central Pool Slicing**: Automatically pull fresh, uncontacted leads from the central database, guaranteeing no two Dots ever contact the same lead.
- **ESP Smart Interleaving**: Ensure each Dot's send queue rotates round-robin across Google, Microsoft, Yahoo, and Corporate domains.
- **AI-Personalized Infill**: Real-time generation of custom opening sentences inserted into designated HTML merge tags, with zero disruption to HTML styling.
- **Automated Telegram Reporting**: Deliver an executive report card to Telegram after a 15-minute bounce audit window, detailing Deliverability %, Bounce %, Spam %, and Inboxing estimates.
- **Safety & Compliance**: Full adherence to human proposal guards, unsubscribe headers, suppression checks, daytime windows, and reputation throttling.

### Non-Goals
- Lead scraping or enrichment from external web sources (assumes leads already exist in the central database or CSV).
- Bypassing standard RFC email deliverability rules or suppression lists.

---

## 3. Database Architecture

Two new tables in Supabase establish the mission lifecycle and lead reservation.

### 3.1 `fleet_missions`
```sql
CREATE TABLE IF NOT EXISTS fleet_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dot_id text NOT NULL REFERENCES fleet_agents(dot_id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  body_html text NOT NULL,
  ai_prompt text,
  ai_fallback_text text DEFAULT 'I came across your profile and wanted to connect directly.',
  target_lead_count int NOT NULL DEFAULT 100,
  sent_count int NOT NULL DEFAULT 0,
  bounced_count int NOT NULL DEFAULT 0,
  complaint_count int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft', -- 'draft', 'running', 'auditing', 'completed', 'paused'
  audit_started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fleet_missions_dot_status
  ON fleet_missions (dot_id, status);
```

### 3.2 `fleet_mission_leads`
```sql
CREATE TABLE IF NOT EXISTS fleet_mission_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id uuid NOT NULL REFERENCES fleet_missions(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  esp_provider text NOT NULL, -- 'google', 'microsoft', 'yahoo', 'corporate'
  queue_order int NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'bounced', 'failed'
  sent_at timestamptz,
  error_message text,
  CONSTRAINT uq_mission_lead UNIQUE (mission_id, lead_id)
);

CREATE INDEX IF NOT EXISTS idx_mission_leads_status_order
  ON fleet_mission_leads (mission_id, status, queue_order);
```

---

## 4. Backend Engine & Services

### 4.1 ESP Smart Balancer (`src/lib/server/fleet-balancer.ts`)
- **Domain Categorizer**:
  - `google`: `gmail.com`, `googlemail.com`, Google MX records.
  - `microsoft`: `outlook.com`, `hotmail.com`, `live.com`, `msn.com`, Microsoft 365 MX.
  - `yahoo`: `yahoo.com`, `ymail.com`, `aol.com`.
  - `corporate`: All other custom company domains.
- **Slicing Logic**:
  Given target quota $N$ (e.g. 100 leads):
  - Fetches uncontacted leads from `leads` table that are not assigned to any active mission or suppression list.
  - Partitions leads into buckets: Google ($40\%$), Microsoft ($30\%$), Yahoo ($20\%$), Corporate ($10\%$). If a bucket has fewer leads, fills proportionally from other buckets.
  - Interleaves the leads in round-robin order: `[Google_0, Microsoft_0, Yahoo_0, Corporate_0, Google_1, ...]`.
  - Inserts the ordered list into `fleet_mission_leads` with incrementing `queue_order`.

### 4.2 AI Infill Personalization (`src/lib/server/fleet-ai-infill.ts`)
- Inspects `body_html` for `{{ai_intro}}` or `{{ai_hook}}`.
- If present, makes an asynchronous inference call to the local OpenDots / Gemini endpoint using lead context (`firstName`, `company`, `jobTitle`).
- Injects the generated text into the placeholder.
- If the AI request times out ($> 3$ seconds) or errors, substitutes `ai_fallback_text` to prevent blocking the send queue.
- Replaces standard tags: `{{firstName}}`, `{{lastName}}`, `{{company}}`, `{{jobTitle}}`, `{{signature}}`.

### 4.3 Paced Sending & Mission Lifecycle
- Operates under `calculateDaytimeWindow` and `getRandomJitterDelay` already verified in `fleet-service.ts`.
- When `sent_count == target_lead_count`:
  - Updates mission status to `auditing` and sets `audit_started_at = now()`.
  - Enters a 15-minute cooldown window to catch deferred SMTP bounces or complaint feedback loops.
- A scheduled cron / audit sweep queries missions in `auditing` where `now() - audit_started_at >= 15 minutes`:
  - Aggregates final metrics:
    - $\text{Delivered} = \text{Sent} - \text{Bounces}$
    - $\text{Bounce Rate} = (\text{Bounces} / \text{Sent}) \times 100\%$
    - $\text{Complaint Rate} = (\text{Complaints} / \text{Sent}) \times 100\%$
    - $\text{Estimated Inboxing} = \max(0, 100 - \text{Bounce Rate}\times 2 - \text{Complaint Rate}\times 10)$
  - Marks mission `status = 'completed'` and `completed_at = now()`.
  - Triggers the Telegram Scorecard report.

### 4.4 Telegram Mission Scorecard (`src/lib/server/telegram-bot.ts`)
- Formats an executive summary card with HTML parse mode:
  - Header with Dot persona name and mailbox.
  - Subject and volume breakdown by ESP provider.
  - Deliverability metrics: Delivered %, Bounce %, Spam %, Inboxing %.
  - Inline keyboard buttons:
    - `[ 📋 View Inbound Replies ]` (Deep-link to `/agents` Replies tab).
    - `[ 🚀 Queue Next Mission ]` (Deep-link or quick-approve next batch).

---

## 5. Frontend UI (`src/components/agents/`)

### 5.1 Mission Drawer (`MissionDrawer.tsx`)
- Triggered by a **"Configure Mission"** button on each Dot card in `FleetPanel.tsx`.
- **Tabs**:
  1. **Content**:
     - Subject Line input.
     - Code/HTML Editor for `body_html`.
     - Live Visual Preview iframe/tab with sample lead data.
     - Quick-insert tag chips (`{{firstName}}`, `{{company}}`, `{{ai_intro}}`, `{{signature}}`).
  2. **AI Personalization**:
     - Custom AI prompt input for `{{ai_intro}}`.
     - Fallback text input.
  3. **Leads & ESP Mix**:
     - Target quota input / slider (10–500 leads).
     - ESP Smart Balancer breakdown preview card.
  4. **Test Send**:
     - Input test email address and click "Send Test Email".
  5. **Launch**:
     - Primary button "Launch Mission".

### 5.2 Fleet Panel Integration (`FleetPanel.tsx`)
- Displays current mission badge under each Dot:
  - 🟢 `Mission Active: "SaaS Outreach" (45/100 sent • 98% health)`
  - 🟡 `Auditing: Finalizing metrics (100/100 sent)`
  - ⚪ `Idle: No active mission`

---

## 6. Verification & Test Plan

1. **ESP Balancer Tests (`fleet-balancer.test.ts`)**:
   - Verify correct domain categorizations (`gmail.com` -> Google, `outlook.com` -> Microsoft, `acme.io` -> Corporate).
   - Verify interleaving maintains balanced round-robin distribution.
   - Verify handling when one provider category has fewer leads than its quota percentage.
2. **AI Infill Tests (`fleet-ai-infill.test.ts`)**:
   - Verify successful insertion of AI text without altering surrounding HTML or styles.
   - Verify timeout/error triggers clean fallback substitution.
   - Verify standard template tags are replaced properly.
3. **Mission Lifecycle & Telegram Tests (`fleet-mission.test.ts`)**:
   - Verify transition from `draft` -> `running` -> `auditing` -> `completed`.
   - Verify 15-minute audit cooldown logic.
   - Verify Telegram scorecard formatting and math calculation.
4. **TypeScript & Static Analysis**:
   - `npx next typegen` and `npx tsc --noEmit` exit 0.
