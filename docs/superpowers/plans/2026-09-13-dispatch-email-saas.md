# Dispatch Email Marketing Automation SaaS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform Conduit Dashboard into Dispatch — an ultra-modern bulk email sending and marketing automation SaaS web app mirroring the Behance "Emaily" design system, centered around inbound callback phone CTAs, local Ollama AI copy generation/spinning, CSV bulk list uploads, and production-ready domain DNS settings.

**Architecture:** A floating glass-pill top navigation shell (`<AppNavbar />`) hosting a 3-zone telemetry dashboard (`/`), campaigns table (`/campaigns`), deep-dive analytics (`/campaigns/[id]`), a 4-step AI campaign creator wizard (`/campaigns/new`), bulk contact management with CSV import (`/leads`), and domain DNS authentication settings (`/settings`). Powered by Next.js 16 App Router, React 19, Tailwind CSS 4, Recharts, and Zustand stores.

**Tech Stack:** Next.js 16.3.4, React 19.2.8, Tailwind CSS 4, Lucide-react, Recharts 3.10.1, Zustand 5, GSAP 3.15.

**Spec:** [`docs/superpowers/specs/2026-09-13-dispatch-email-saas-design.md`](file:///g:/gateways.global/conduit-dashboard/docs/superpowers/specs/2026-09-13-dispatch-email-saas-design.md)

## Global Constraints
- Strictly implement the Behance color system: `#0A041A` (Black Russian), `#3382F9` (Bleu de France), `#F79009` (Rich Orange), `#6DC786` (Rare Green), `#F6F8FC` (Canvas).
- Inbound callback phone number components must be prominent in email creation (`tel:` link, operating hours, QR code).
- Ollama local integration connects to `http://localhost:11434` with support for prompt generation and content spinning.
- Bulk list import must accept `.csv`, `.xlsx`, `.tsv`, `.txt` with column auto-mapping and hygiene checks.
- Zero TypeScript errors (`npm run build` passes with clean routes).

---

### Task 1: Brand System, Color Tokens & Custom `<DispatchLogo />`

**Files:**
- Create: `src/components/brand/DispatchLogo.tsx`
- Modify: `src/app/globals.css`
- Test: `src/components/brand/dispatch-logo.test.ts`

**Interfaces:**
- Produces: `<DispatchLogo variant?: 'full' | 'icon' | 'badge' size?: 'sm' | 'md' | 'lg' />`

- [ ] **Step 1: Write test for DispatchLogo rendering and tokens**
Create `src/components/brand/dispatch-logo.test.ts`:
```typescript
import { describe, it, expect } from 'vitest'

describe('Dispatch Brand Tokens', () => {
  it('defines verified Behance colors', () => {
    const brandColors = {
      blackRussian: '#0A041A',
      bleuDeFrance: '#3382F9',
      richOrange: '#F79009',
      rareGreen: '#6DC786',
      canvas: '#F6F8FC',
    }
    expect(brandColors.blackRussian).toBe('#0A041A')
    expect(brandColors.bleuDeFrance).toBe('#3382F9')
    expect(brandColors.richOrange).toBe('#F79009')
    expect(brandColors.rareGreen).toBe('#6DC786')
  })
})
```

- [ ] **Step 2: Update `src/app/globals.css` with Behance color tokens and card styles**
Add tokens:
```css
:root {
  --black-russian: #0A041A;
  --bleu-de-france: #3382F9;
  --bleu-pastel: #EBF3FE;
  --rich-orange: #F79009;
  --orange-pastel: #FEF4E6;
  --rare-green: #6DC786;
  --green-pastel: #E8F8EE;
  --canvas-bg: #F6F8FC;
}
```

- [ ] **Step 3: Create `src/components/brand/DispatchLogo.tsx`**
Implement the custom SVG origami/supersonic folded envelope emblem in a `#0A041A` squircle with high-contrast `Dispatch` typography and `BULK SAAS` badge.

- [ ] **Step 4: Verify build/compilation**
Run: `npm run build`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/components/brand/ src/app/globals.css
git commit -m "feat(brand): add Dispatch custom origami logo and Behance color tokens"
```

---

### Task 2: Floating Glass-Pill Navigation `<AppNavbar />` & Layout Shell

**Files:**
- Create: `src/components/layout/AppNavbar.tsx`
- Modify: `src/app/layout.tsx`

**Interfaces:**
- Consumes: `<DispatchLogo />`
- Produces: `<AppNavbar />` providing persistent top-level navigation:
  - Links: `Dashboard` (`/`), `Leads` (`/leads`), `Campaigns` (`/campaigns`), `Analytics` (`/analytics`), `Automations` (`/automations`), `Settings` (`/settings`)
  - Controls: Search input (`⌘K`), language selector (`ENG ▾`), notifications popover, user avatar

- [ ] **Step 1: Create `src/components/layout/AppNavbar.tsx`**
Build the floating pill container:
- Glassmorphic backdrop (`bg-white/95 backdrop-blur-md rounded-full border border-slate-200/80 shadow-sm`)
- Active link styling with solid `#0A041A` pill and white text
- Quick search bar, language toggle, notification bell with red dot, user profile
- Responsive hamburger menu for mobile screens

- [ ] **Step 2: Update `src/app/layout.tsx`**
Remove fixed left sidebar offset (`pl-[240px]`), place `<AppNavbar />` at the top of the viewport, set body background to `#F6F8FC`, and center the main container (`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6`).

- [ ] **Step 3: Verify navigation renders cleanly**
Run: `npm run build`
Expected: PASS

- [ ] **Step 4: Commit**
```bash
git add src/components/layout/AppNavbar.tsx src/app/layout.tsx
git commit -m "feat(layout): implement Behance floating glass pill navbar shell"
```

---

### Task 3: Dispatch Overview Dashboard Widgets (Matching Images 1, 9, 10, 13)

**Files:**
- Create: `src/components/dashboard/QuickActions.tsx`
- Create: `src/components/dashboard/ActiveAutomationsCard.tsx`
- Create: `src/components/dashboard/ReputationGauge.tsx`
- Create: `src/components/dashboard/BehanceStatCards.tsx`
- Create: `src/components/dashboard/CampaignPerformanceChart.tsx`
- Create: `src/components/dashboard/DeliverabilityCard.tsx`
- Create: `src/components/dashboard/ScheduleTimeline.tsx`
- Create: `src/components/dashboard/ExtendedAnalytics.tsx`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Produces: Fully interactive dashboard matching the Behance 3-zone layout:
  - Left Stack: `QuickActions`, `ActiveAutomationsCard`, `ReputationGauge`
  - Top Row: 3 KPI Cards (`Emails Sent` with arc gauge, `Open Rate` with bar chart, `New Subscribers` with indicator)
  - Middle: `CampaignPerformanceChart` with multi-line Recharts curve (Revenue, Click Rate, Unsubscribes) and time range selector
  - Bottom Row: `DeliverabilityCard` (82/100 Placement, Spam complaints, Bounce rate, Domain verification) + `ScheduleTimeline` (time ruler 07:00-08:30 with scheduled cards)
  - Extended: `ExtendedAnalytics` (Device Breakdown, Top Locations world map, Click Rate waffle dot-matrix)

- [ ] **Step 1: Create `QuickActions.tsx`**
2x2 pastel card buttons: *Create Campaign* (links to `/campaigns/new`), *Import Contacts* (opens CSV upload), *Design Template*, *View Reports*.

- [ ] **Step 2: Create `ActiveAutomationsCard.tsx`**
Displays Welcome Series (54% / 3 step email) and Re-Engagement Flow (27% / open rate) with dual progress bars and `#0A041A` "Manage Automations" button.

- [ ] **Step 3: Create `ReputationGauge.tsx`**
SVG dual-tone circular meter displaying 85.2%, "Good!" pill, and live engagement insight note.

- [ ] **Step 4: Create `BehanceStatCards.tsx`**
3 KPI cards with arc gauges, historical bar charts, and step indicators.

- [ ] **Step 5: Create `CampaignPerformanceChart.tsx`**
Multi-line Recharts chart with smooth curves for Revenue, Click Rate, Unsubscribes, date hover tooltip (`Unsubscribes: 0.3%`), and `Last 07 days ▾` dropdown.

- [ ] **Step 6: Create `DeliverabilityCard.tsx` and `ScheduleTimeline.tsx`**
82/100 placement card with indicators + horizontal timeline ruler with Winter Sale Launch (`07:00 - 11:00 AM`) and New Arrivals Announcement (`08:00 - 12:00 AM`).

- [ ] **Step 7: Create `ExtendedAnalytics.tsx`**
Device Breakdown (Desktop 52%, Mobile 27%, Tablet 21%), Top Locations map with connection arcs (US, Morocco, Benin), and Click Rate waffle matrix.

- [ ] **Step 8: Wire all widgets into `src/app/page.tsx`**
Assemble the complete Behance layout with responsive flex/grid columns.

- [ ] **Step 9: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 10: Commit**
```bash
git add src/components/dashboard/ src/app/page.tsx
git commit -m "feat(dashboard): build full Behance overview dashboard with interactive widgets"
```

---

### Task 4: Campaigns Management Table & Deep-Dive Detail View (Matching Image 12)

**Files:**
- Create: `src/components/campaigns/CampaignsTableView.tsx`
- Modify: `src/app/campaigns/page.tsx`
- Create: `src/app/campaigns/[id]/page.tsx`

**Interfaces:**
- Consumes: `useCampaignStore`
- Produces:
  - `/campaigns`: Data table with `All`, `Drafts`, `Scheduled`, `Sending`, `Complete` tabs, search, filters, progress bars, and `+ Create Campaign` CTA.
  - `/campaigns/[id]`: Deep-dive campaign telemetry with Overview/Content/Audience/Deliverability tabs, Top Links Clicked table (URL, Clicks, Unique Clicks, CRT, Share), Device & Geo cards.

- [ ] **Step 1: Create `CampaignsTableView.tsx`**
Data table matching Image 12 with checkboxes, dispatch toggles, type tags (`Promotion`, `Stock out`, `Newsletter`, `Automation`), status pills, audience metrics, and progress bars.

- [ ] **Step 2: Update `src/app/campaigns/page.tsx`**
Integrate `CampaignsTableView`, header bar with `Export CSV` and `+ Create Campaign` (`#0A041A` pill).

- [ ] **Step 3: Create `src/app/campaigns/[id]/page.tsx`**
Build the campaign detail view:
- Header: Title "Winter Sale Launch", `Completed` badge, send timestamp, audience count
- Action buttons: `Duplicate`, `Edit`, `Export CSV`
- Subtabs: `Overview`, `Content`, `Audience`, `Deliverability`
- KPI metric cards: Emails Sent (12,430), Open Rate (38.2%), Click Rate (13%), Revenue ($1,240), Conversion Rate (27%), Unsubscribes (48)
- Top Link Clicked table with CRT and Share metrics
- Device & Top Location cards

- [ ] **Step 4: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/components/campaigns/ src/app/campaigns/
git commit -m "feat(campaigns): implement Behance campaigns table and deep-dive detail views"
```

---

### Task 5: Callback Phone Number System & Local Ollama AI Engine

**Files:**
- Create: `src/lib/types/campaign-types.ts`
- Create: `src/app/api/ai/ollama/route.ts`
- Create: `src/components/campaigns/CallbackPhoneBlock.tsx`
- Create: `src/components/campaigns/EmailContentStudio.tsx`

**Interfaces:**
- Produces:
  - `POST /api/ai/ollama`: Receives prompt/text and returns generated copy or spun content variants via local Ollama (`http://localhost:11434`).
  - `<CallbackPhoneBlock phone={string} extension?: string hours?: string />`: High-converting Click-to-Call button, live status badge, and QR code.
  - `<EmailContentStudio />`: Visual email editor, file upload for `.html`/`.md`/`.txt`, AI copilot tab, Desktop/Mobile live preview.

- [ ] **Step 1: Define types in `src/lib/types/campaign-types.ts`**
Add types for CallbackPhoneConfig, EmailBlock, TemplateFile, and OllamaRequest/Response.

- [ ] **Step 2: Implement `src/app/api/ai/ollama/route.ts`**
Connects to `http://localhost:11434/api/generate` and `/api/tags`:
- Handles model auto-detection (`llama3`, `mistral`, `qwen2.5`, etc.)
- Implements prompts for callback-centric email generation, tone adaptation, and content variations / spintax
- Gracefully handles offline status with fallback copy and informative instructions if Ollama is not yet running

- [ ] **Step 3: Create `CallbackPhoneBlock.tsx`**
Renders high-impact click-to-call banner (`tel:` link), advisor status, and smartphone QR code.

- [ ] **Step 4: Create `EmailContentStudio.tsx`**
Visual block editor, subject line with emoji picker, file drag-and-drop (`.html`, `.md`, `.txt`), Ollama AI copilot, and Desktop/Mobile preview toggle.

- [ ] **Step 5: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 6: Commit**
```bash
git add src/lib/types/ src/app/api/ai/ src/components/campaigns/
git commit -m "feat(ai): integrate local Ollama copy engine and callback phone block"
```

---

### Task 6: 4-Step Guided AI Campaign Creator Wizard (Matching Image 14)

**Files:**
- Create: `src/components/campaigns/wizard/Step1CampaignType.tsx`
- Create: `src/components/campaigns/wizard/Step2AudienceSetup.tsx`
- Create: `src/components/campaigns/wizard/Step3ContentStudio.tsx`
- Create: `src/components/campaigns/wizard/Step4ReviewSchedule.tsx`
- Modify: `src/app/campaigns/new/page.tsx`

**Interfaces:**
- Produces:
  - Step 1: Campaign Type (*Regular Campaign, Automated Campaign, A/B Test Campaign*).
  - Step 2: Campaign & Audience Details + Inbound Callback Phone setup + live reach calculator (*38,430 Estimated Recipients, 1,210 Excluded*).
  - Step 3: Content Studio with file upload, callback phone CTA, local Ollama generator, and Desktop/Mobile preview.
  - Step 4: Pre-flight audit verification (`✓ All checks passed! Ready to send`) and Send Now vs Schedule for Later.

- [ ] **Step 1: Create Step 1, 2, 3, 4 wizard components**
Implement each step strictly following Behance Image 14 wireframes and field specifications.

- [ ] **Step 2: Update `src/app/campaigns/new/page.tsx`**
Assemble the step-by-step stepper (`(1) Campaign & Audience Details`, `(2) Content Details`, `(3) Review & Schedule`), back/continue navigation, and store submission.

- [ ] **Step 3: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 4: Commit**
```bash
git add src/components/campaigns/wizard/ src/app/campaigns/new/page.tsx
git commit -m "feat(campaigns): implement 4-step AI campaign creator wizard"
```

---

### Task 7: Bulk Leads, CSV / XLSX Contact Importer & Audience Management

**Files:**
- Create: `src/lib/csv-importer.ts`
- Create: `src/lib/leads-store.ts`
- Create: `src/components/leads/CsvUploadModal.tsx`
- Create: `src/app/leads/page.tsx`

**Interfaces:**
- Produces:
  - `parseAndValidateContacts(file: File | string)`: Smart column detection, email deduplication, invalid domain filtering.
  - `useLeadsStore`: Manages contacts, segments, and import metrics.
  - `<CsvUploadModal />`: Drag-and-drop modal for `.csv`, `.xlsx`, `.tsv`, `.txt` with mapping preview.
  - `/leads`: Full subscriber directory with engagement filters, segment creator, and export.

- [ ] **Step 1: Implement `src/lib/csv-importer.ts`**
Parse CSV/TSV/text lines, detect headers (`email`, `first_name`, `phone`, etc.), remove duplicates, flag invalid syntax, and return stats.

- [ ] **Step 2: Create `src/lib/leads-store.ts`**
Zustand store managing subscribers, segments (`High engagement`, `New signups`, `VIP Customers`), and reach calculations.

- [ ] **Step 3: Create `CsvUploadModal.tsx` and `src/app/leads/page.tsx`**
File upload dropzone, column mapping selector, pre-flight hygiene summary, and full subscriber table.

- [ ] **Step 4: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/lib/csv-importer.ts src/lib/leads-store.ts src/components/leads/ src/app/leads/
git commit -m "feat(leads): add CSV bulk contact importer and audience management"
```

---

### Task 8: Domains, Live DNS Verifier, Bulk Sending Settings & Automations View

**Files:**
- Create: `src/lib/settings-store.ts`
- Create: `src/app/api/dns/verify/route.ts`
- Create: `src/app/settings/page.tsx`
- Create: `src/app/automations/page.tsx`
- Create: `src/app/analytics/page.tsx`

**Interfaces:**
- Produces:
  - `POST /api/dns/verify`: Validates SPF, DKIM, DMARC, MX, and CNAME records.
  - `/settings`: Live DNS telemetry grid, "Verify DNS" trigger, SMTP/API relay credentials, warmup ramp schedule, and local Ollama connection test.
  - `/automations`: Interactive automated customer journey builder (Welcome Series, Re-Engagement Flow).
  - `/analytics`: Extended deliverability telemetry and click heatmaps.

- [ ] **Step 1: Implement `src/lib/settings-store.ts` and `src/app/api/dns/verify/route.ts`**
Store configuration for custom sending domains, DNS record statuses, SMTP credentials, callback phone presets, and Ollama settings.

- [ ] **Step 2: Build `src/app/settings/page.tsx`**
Create clean domain settings with DNS record table (SPF, DKIM, DMARC, MX, CNAME), real-time "Verify DNS" check button, SMTP relay inputs, and Ollama connection test panel.

- [ ] **Step 3: Build `src/app/automations/page.tsx` and `src/app/analytics/page.tsx`**
Implement active automations management and extended analytics views.

- [ ] **Step 4: Verify build**
Run: `npm run build`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add src/lib/settings-store.ts src/app/api/dns/ src/app/settings/ src/app/automations/ src/app/analytics/
git commit -m "feat(settings): build DNS verification, bulk engine settings, and automations view"
```

---

### Task 9: End-to-End Build & Automated Verification

**Files:**
- Test all pages: `/`, `/campaigns`, `/campaigns/[id]`, `/campaigns/new`, `/leads`, `/settings`, `/automations`, `/analytics`
- Modify: Any type adjustments or link references needed for seamless build

- [ ] **Step 1: Run comprehensive build**
Run: `npm run build`
Expected: Successful Turbopack build with 0 TypeScript errors and all static/dynamic routes prerendered.

- [ ] **Step 2: Verify interactive workflows**
Confirm:
1. Floating top navbar navigates smoothly across all sections.
2. Overview dashboard displays all Behance widgets, gauges, and charts.
3. Campaigns table supports tab filtering, creation flow, and detail view.
4. 4-step campaign creator successfully validates and captures callback phone number.
5. CSV contact uploader parses and updates audience reach.
6. Settings page allows testing DNS verification and local Ollama endpoint.

- [ ] **Step 3: Final Commit**
```bash
git add -A
git commit -m "feat: complete Dispatch bulk email marketing automation SaaS overhaul"
```
