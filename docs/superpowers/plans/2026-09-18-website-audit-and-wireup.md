# Website Full Audit & Wire-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Audit the entire website and eliminate all hardcoded mock data, disconnected UI controls, and simulated fake actions. Wire every page (Analytics, Automations, Overview Dashboard Cards, Mailbox Management DNS, and Settings Throttling) to real Supabase tables, Mailcow/Cloudflare DNS verification APIs, and live telemetry so the application displays honest data and executes real backend actions.

**Architecture:**
1. **Analytics (`/analytics`):** Replace static mock data arrays and fake KPI numbers with dynamic aggregates from `useCampaignStore` (`campaigns`, `sendStatsRows`, `stats`) and provide a real CSV export function. When 0 sends exist, render an honest empty state instead of fake high-volume spikes.
2. **Automations (`/automations` & `ActiveAutomationsCard`):** Replace mock workflow templates and fake personas with the 4 live production system engines (Adaptive Warmup Engine, Bounce & Reputation Circuit Breaker, Suppression & Blocklist Sync, Inbound Telephone Callback Bridge) and real activity logs from `fetchAuditLog()`.
3. **Overview Dashboard Components (`ScheduleTimeline`, `ExtendedAnalytics`, `BehanceStatCards`):** Replace hardcoded campaign names, static device/location numbers, and static SVG badges with dynamic values from `useCampaignStore` and `useLeadsStore`, with graceful empty states.
4. **Mailbox Management DNS (`/manage`):** Replace `setTimeout` simulation in `handleRefreshDNS` and hardcoded Google SPF/DKIM strings with live calls to `/api/dns/verify?domain=gateways.global` to display real verified DNS records.
5. **Settings Warmup & Throttling (`/settings`):** Connect `WarmupThrottleTab` to persist rules via `upsertDomainSettings` in Supabase and pull live warmup stage from `useCampaignStore` / `mailbox_warmup`.

**Tech Stack:** Next.js 16 (App Router), React, TypeScript, Zustand, Tailwind CSS, Recharts, Lucide Icons, Supabase (PostgreSQL), Node.js `dns/promises`.

## Global Constraints
- Do NOT touch n8n.
- Preserve Mailcow direct SMTP (port 587) as sending engine.
- Always enforce warmup limits from `mailbox_warmup` (Day 2 / 250 cap).
- Database operations must use valid UUIDs.
- No misleading mock numbers: if 0 campaigns or sends exist, display honest 0 counts and clean empty states.

---

### Task 1: Wire Live Telemetry & Real CSV Export on Analytics Page
### Task 2: Wire Live System Automations & Real Audit Trail on Automations Page
### Task 3: Fix Hardcoded Overview Dashboard Components
### Task 4: Connect Real DNS Verification to Mailbox Management
### Task 5: Wire Settings Warmup & Throttling Persistence to Supabase
### Task 6: Local Build, VPS Deployment & Live Verification
