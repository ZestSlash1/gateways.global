# Design Spec: Email Blasting Engine & Award-Winning Dashboard Overhaul

**Target Domain**: `gateways.global`  
**Date**: 2026-09-11  
**Status**: Draft for Review  

---

## 1. Overview & Purpose

The objective of this project is to transform `gateways.global` into a world-class, award-winning email infrastructure and dispatch mission control. In addition to delivering real-time deliverability telemetry and mailbox health monitoring, the dashboard will introduce an **Integrated Campaign & Email Blasting Suite**. 

This allows users to import target recipient lists, craft personalized templates with spintax support, assign dispatch quotas across authenticated sender mailboxes, and trigger resilient, throttled blast campaigns with real-time progress monitoring and an instant emergency kill-switch.

---

## 2. Architecture & Data Flow

To ensure maximum deliverability and bulletproof reliability, we employ a **Hybrid Architecture** combining Supabase for persistent state and audit history with lightweight n8n webhooks for orchestration.

```
┌─────────────────────────────────────────────────────────────┐
│                 gateways.global Dashboard                   │
│  - Campaign Composer & CSV Importer                         │
│  - Live Blast Telemetry & Queue Monitor                     │
│  - Mailbox Fleet Manager & Health Tracker                   │
└──────────────┬───────────────────────────────▲──────────────┘
               │ 1. Write Campaign & Queue     │ 4. Real-time status sync
               ▼                               │    (Supabase subscriptions)
┌──────────────────────────────────────────────┴──────────────┐
│                  Supabase (db.slatebase.dev)                │
│  - campaigns (id, name, subject, body, status, throttles)   │
│  - blast_queue (id, campaign_id, recipient, status, sent_at)│
│  - mailboxes (sender identities, health, daily limits)      │
└──────────────┬──────────────────────────────────────────────┘
               │ 2. POST /api/campaigns/blast
               │    -> forwards to N8N_GO_LIVE_WEBHOOK
               ▼
┌─────────────────────────────────────────────────────────────┐
│                       n8n Dispatcher                        │
│  - Consumes campaign kickoff webhook { campaignId }         │
│  - Fetches pending recipients from Supabase in batches      │
│  - Dispatches emails via Mailcow SMTP across mailbox pool   │
│  - Updates blast_queue status (sent / bounced / opened)     │
└─────────────────────────────────────────────────────────────┘
```

### 2.1 Database Schema (Supabase)

#### `campaigns` Table
- `id` (uuid, primary key, default: `gen_random_uuid()`)
- `name` (text, not null)
- `domain` (text, not null, default: `'gateways.global'`)
- `subject` (text, not null)
- `body_template` (text, not null)
- `status` (text: `'draft'` | `'scheduled'` | `'running'` | `'paused'` | `'completed'` | `'failed'`)
- `total_leads` (int, default: 0)
- `sent_count` (int, default: 0)
- `delivered_count` (int, default: 0)
- `opened_count` (int, default: 0)
- `replied_count` (int, default: 0)
- `bounced_count` (int, default: 0)
- `throttling` (jsonb, containing `{ minDelaySeconds: number, maxDelaySeconds: number, maxPerHour: number, selectedMailboxes: string[] }`)
- `created_at` (timestamptz, default: `now()`)
- `started_at` (timestamptz, nullable)
- `completed_at` (timestamptz, nullable)

#### `blast_queue` Table
- `id` (uuid, primary key, default: `gen_random_uuid()`)
- `campaign_id` (uuid, references `campaigns.id` on delete cascade)
- `recipient_email` (text, not null)
- `recipient_data` (jsonb, e.g. `{ firstName: "Jane", company: "Acme Corp" }`)
- `status` (text: `'pending'` | `'processing'` | `'sent'` | `'bounced'` | `'failed'`)
- `assigned_mailbox` (text, sender email address)
- `error_message` (text, nullable)
- `sent_at` (timestamptz, nullable)

#### `mailboxes` Table
- `id` (uuid, primary key)
- `domain` (text, default: `'gateways.global'`)
- `email` (text, unique, not null)
- `provider` (text: `'Google Workspace'` | `'Microsoft 365'` | `'Custom SMTP'`)
- `warmup_stage` (text)
- `daily_limit` (int, default: 250)
- `sent_today` (int, default: 0)
- `health_score` (numeric, default: 99.0)
- `status` (text: `'active'` | `'warming'` | `'paused'`)

### 2.2 Server API Routes
- **`POST /api/campaigns/blast`**:
  Accepts `{ campaignId, domain, action: 'start' | 'pause' | 'resume' }`. Validates that the campaign exists and has pending queue items, updates the campaign state, and dispatches an authenticated HTTP POST payload to `N8N_GO_LIVE_WEBHOOK`.

---

## 3. Award-Winning UI & UX Design System

### 3.1 Visual Language & Aesthetic
- **Cyber-Sleek Glassmorphism**: Translucent liquid-glass surfaces (`LiquidGlassWrapper` and enhanced `.glass` / `.glass-sheet` utilities) paired with high-contrast slate-900 typography, deep dark glass accents, and radiant gradient illumination blobs.
- **Glowing Telemetry Status Accents**:
  - **Live Dispatch**: Emerald neon glow (`#10b981`, pulsing indicator).
  - **Warmup Staging**: Warm amber aura (`#f59e0b`).
  - **Infrastructure Health**: Electric indigo / violet (`#6366f1`).
- **Responsive Layout Architecture**:
  - Sticky glass sidebar on desktop (`>= 1024px`).
  - Mobile hamburger drawer with fluid slide-over transitions (`< 1024px`), eliminating layout clipping on mobile/tablets.
  - Consistent max-w-7xl centered layout with balanced padding.

### 3.2 Page-by-Page Specifications

#### 1. Overview Page (`/`)
- **Active Blast Telemetry Banner**: Displays currently running campaign progress (e.g. `Blasting "Q3 Enterprise Outreach" — 420 / 1,200 (35%)`), speed gauge (messages/minute), and instant Pause/Halt controls.
- **Top Metrics Strip**: GSAP count-up cards for Total Dispatched, Delivered Rate, Open Rate, and Conversion/Replies.
- **5-Node Pipeline Strip**: Real-time status nodes (DNS Auth -> Warmup Pool -> Sequencing -> Dispatch Queue -> Telemetry).
- **Ramp Schedule & Funnel**: Interactive Recharts visualization comparing target scaling curves against actual delivery.
- **Real-Time Event Stream**: Live ticker displaying the latest individual dispatch events and deliverability logs.

#### 2. Campaigns & Blast Studio (`/campaigns`)
- **Campaigns Hub**:
  - Tabbed views for **Active**, **Scheduled**, and **Completed** blasts.
  - Metric summary cards: Active Blasts, Total In Queue, Avg Deliverability (%).
  - Quick action to open the **Blast Studio Wizard**.
- **Blast Studio (Multi-Step Creation Flow)**:
  - **Step 1: Setup & Audience**:
    - Campaign title and target sender domain (`gateways.global`).
    - Audience import: Drag-and-drop CSV file uploader or direct paste.
    - Automatic CSV header parsing (`email`, `firstName`, `company`, etc.) with row preview and syntax validation counter.
  - **Step 2: Subject & Body with Spintax**:
    - Subject input supporting variable tags and spintax (e.g. `{Quick question|Touching base}`).
    - Email body editor supporting dynamic merge variables (`{{firstName}}`, `{{company}}`).
    - Live Preview & Spintax Simulator: lets user click "Spin" to preview randomized variants before launch.
  - **Step 3: Mailbox Pool & Safety Throttling**:
    - Multi-select sender mailboxes from the fleet.
    - Automatic fleet capacity calculator: verifies total leads against combined daily limits.
    - Sending throttle controls: minimum/maximum randomized delay per message (default: 20–45s).
    - **Test Send Trigger**: Send an instant test copy to a custom email address to inspect live formatting in your own inbox.
  - **Step 4: Launch Confirmation Gate**:
    - Summary confirmation modal displaying total recipients, estimated run time, selected mailboxes, and deliverability risk score.
    - "Fire Blast" execution button that persists to Supabase and triggers the n8n kickoff webhook.

#### 3. Mailbox Fleet (`/manage`)
- **Fleet Summary**: Connected accounts counter, warmup stage badges, aggregate daily capacity gauge.
- **Interactive "Connect Mailbox" Modal**: Form to provision Google Workspace, Microsoft 365, or Custom SMTP sender credentials.
- **Fleet Inventory Table**: Searchable, filterable mailbox list with health score gauges, individual pause/warmup controls, and quota meters.
- **Live DNS Verification Matrix**: Real-time record health indicators for SPF, DKIM (2048-bit), and DMARC enforcement policies.

---

## 4. Safety Controls & Anti-Burn Protections

1. **Reputation Limit Capping**: Blasts cannot exceed the sum of healthy daily limits of active mailboxes.
2. **List Sanitization**: Pre-flight duplicate removal and regex-based email syntax validation.
3. **Randomized Dispatch Jitter**: Enforced delay intervals between dispatches to mimic natural human behavior.
4. **Emergency Kill-Switch**: Accessible from the Topbar and Overview page, allowing instant halting of all active dispatches.
5. **Resilient Staging Fallback**: When Supabase or n8n are offline during development, high-fidelity mock streaming ensures the entire UI remains 100% interactive and testable.

---

## 5. Verification & Test Plan

1. **Compilation & Build**: Verify `npm run build` passes with 0 TypeScript or linting errors.
2. **Component & Flow Verification**:
   - Verify CSV parsing and variable extraction with sample CSVs.
   - Verify spintax parser produces valid randomized permutations.
   - Verify test send trigger dispatches cleanly.
   - Verify campaign creation persists into state/store.
3. **Responsive Design Verification**:
   - Inspect layout on Desktop (1440px), Tablet (768px), and Mobile (375px) viewports to confirm zero horizontal clipping.
