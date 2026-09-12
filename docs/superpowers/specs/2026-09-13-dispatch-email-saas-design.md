# Technical Design Specification: Dispatch Email Marketing Automation SaaS

- **Product Name**: Dispatch (formerly Conduit Dashboard)
- **Document Date**: 2026-09-13
- **Status**: Approved for Planning
- **Design Inspiration**: Behance Gallery 244616363 (*Email Marketing Automation SaaS Web App UI UX*)

---

## 1. Executive Summary & Product Vision

**Dispatch** is a market-leading bulk email sending and marketing automation SaaS web platform designed for high-velocity dispatching, rock-solid inbox deliverability, and direct-response conversions centered around **inbound callback phone numbers**.

Taking direct architectural and visual inspiration from the Behance "Emaily" design system, Dispatch transitions Conduit Dashboard into an ultra-modern, high-fidelity SaaS web app. It provides:
1. An airy, floating glass-pill navigation shell with bespoke geometric branding.
2. A multi-widget telemetry dashboard featuring reputation gauges, real-time performance line charts, deliverability diagnostics, and timeline scheduling.
3. Complete campaign management with data tables, progress trackers, and deep-dive analytics (top links clicked, CRT, share rates).
4. A 4-step guided AI Campaign Creation Studio with local **Ollama** AI generation/spinning, file uploaders (`.html`, `.md`, `.csv`, `.xlsx`), and prominent click-to-call direct response components.
5. Production-ready domain settings wired with live SPF, DKIM, DMARC, and MX DNS verification, SMTP/API relay configuration, and mailbox warmup throttling.

---

## 2. Brand Identity & Design System

### 2.1 Color Tokens
The color architecture rigorously implements the verified Behance palette:

| Token Name | Hex Value | Role & Usage |
| :--- | :--- | :--- |
| **Black Russian** | `#0A041A` | Primary brand contrast, active navigation pills, primary CTA buttons (`Continue`, `Create Campaign`), high-contrast headings |
| **Bleu de France** | `#3382F9` | Primary action accent, chart curves, radial arc gauges, active step indicators, hyperlinks |
| **Bleu Pastel** | `#EBF3FE` | Soft pill backgrounds, secondary badges, quick action tint |
| **Rich Orange** | `#F79009` | Secondary accent, revenue metrics, timeline notices, warning indicators |
| **Orange Pastel** | `#FEF4E6` | Revenue tags, secondary progress bars, warning pill backgrounds |
| **Rare Green** | `#6DC786` | Positive conversion badges, deliverability health status (`Verified`, `Stable`), high performance meters |
| **Green Pastel** | `#E8F8EE` | Health indicators, successful pre-flight check containers |
| **Canvas Background**| `#F6F8FC` | Main viewport canvas, airy and distraction-free |
| **Card Surface** | `#FFFFFF` | Rounded cards with subtle border `border-slate-100` and soft shadow `shadow-[0_4px_24px_rgba(10,4,26,0.04)]` |

### 2.2 Typography & Shape Language
- **Font Family**: Inter (`--font-sans`), clean neo-grotesque with tabular numbers for telemetry.
- **Card Radii**: `rounded-2xl` (16px) to `rounded-3xl` (24px) with smooth antialiased borders.
- **Pills & Buttons**: `rounded-full` for all action buttons, navigation tabs, and status tags.

### 2.3 Custom Logo Mark (`<DispatchLogo />`)
- **Symbol**: A precision SVG geometric mark composed of interlocking origami facets forming an envelope transforming into a supersonic forward vector.
- **Surrounding**: `#0A041A` rounded squircle pebble with specular edge lighting.
- **Color Accent**: Gradient folds in `#3382F9` to `#F79009` with a `#6DC786` delivery dot.
- **Wordmark**: Bold `Dispatch` lettering with high-contrast slate-900 typography and a micro-badge `BULK SAAS`.

---

## 3. Global App Shell & Navigation (`<AppNavbar />`)

Replacing the fixed left sidebar with the floating top-nav pill bar:
* **Position & Container**: Sticky floating bar (`max-w-7xl mx-auto mt-3 px-5 py-2.5 bg-white/95 backdrop-blur-md rounded-full border border-slate-200/80 shadow-sm flex items-center justify-between z-50`).
* **Navigation Links**:
  * **Dashboard** (`/`): Overview metrics, quick actions, deliverability score, campaign performance.
  * **Leads** (`/leads`): Contact lists, CSV bulk uploader, segments, and filter rules.
  * **Campaigns** (`/campaigns`): Data table of all campaigns with status tabs and creation trigger.
  * **Analytics** (`/analytics`): Extended telemetry, click heatmaps, device and geo maps.
  * **Automations** (`/automations`): Active journeys (Welcome series, re-engagement drip).
  * **Settings** (`/settings`): Domains, DNS verification, SMTP relays, Ollama AI config.
* **Header Controls**:
  * Quick search input (`Search campaigns, leads...`) with keyboard shortcut `⌘K`.
  * Language/Region dropdown (`ENG ▾`).
  * Notification center with animated red unread beacon.
  * User profile avatar with active online ring.
  * Mobile responsive drawer menu for viewports under `1024px`.

---

## 4. Page Architecture & Feature Specifications

### 4.1 Overview Dashboard (`/`)
Matches Images 1, 9, 10, and 13:
1. **Left Stack (`w-full lg:w-[320px]` shrink-0)**:
   - **Quick Actions**: 2x2 pastel card grid:
     - *Create Campaign* (soft lavender, envelope icon → opens wizard).
     - *Import Contacts* (soft cyan, tray icon → opens CSV modal).
     - *Design Template* (soft green, layout icon → opens template studio).
     - *View Reports* (soft coral, chart icon → jumps to analytics).
   - **Active Automations**:
     - "Welcome Series" (54% / 3 step email) with blue level bar.
     - "Re-Engagement Flow" (27% / open rate) with orange level bar.
     - "Manage Automations" full-width `#0A041A` pill button.
   - **Reputation Score**:
     - Dual-tone circular SVG gauge displaying **`85.2%`** with **"Good!"** pill.
     - Live footer: *"Reputation Score is auto generated based on recent engagements 85.2% high performance"*.
2. **Top Metric KPI Row**:
   - *Emails Sent*: `12,430` (`+6.3%` green pill) + semi-circular radial gauge (`12k+`).
   - *Open Rate*: `38.2%` (`-27%` coral pill) + mini bar chart.
   - *New Subscribers*: `+1,248` (`+12%` blue pill) + progress step bar (`1k+`).
3. **Campaign Performance (Multi-Line Interactive Chart)**:
   - Compares: 🔵 Revenue, 🟠 Click Rate, 🟣 Unsubscribes.
   - Controls: `Last 07 days ▾` / `Last 30 days` toggle, expand view.
   - Interactive hover tooltip (`Unsubscribes: 0.3%`).
4. **Bottom Grid: Deliverability & Schedule Timeline**:
   - *Deliverability Score Card*:
     - Metric: `82/100 Placement` ("Your inbox placement is healthy").
     - Segmented placement progress bar.
     - Health checks: Spam complaints (`• Low`), Bounce rate (`• Stable`), Domain authentication (`• Verified`).
   - *Schedule Campaign Timeline*:
     - Time ruler: `07:00`, `7:15`, `7:30`, `7:45`, `8:00`, `8:15`, `8:30`.
     - Dotted "Today" reference line.
     - Cards: "Winter Sale Launch" (`07:00 - 11:00 AM`, blue) & "New Arrivals Announcement" (`08:00 - 12:00 AM`, orange).
5. **Deep Analytics Widgets**:
   - *Device Breakdown*: Desktop (52%), Mobile (27%), Tablet (21%) with striped progress bars.
   - *Top Locations*: Interactive world map with markers for United States (`6,210`), Morocco (`5,700`), Benin (`3,960`).
   - *Click Rate Waffle Matrix*: Dot matrix displaying 27.2% top CTR.

---

### 4.2 Campaigns Management & In-Depth Details (`/campaigns` & `/campaigns/[id]`)
Matches Image 12:
1. **Campaigns List View**:
   - Tabs: `All` | `Drafts` | `Scheduled` | `Sending` | `Complete`.
   - Actions: `Export CSV` and `+ Create Campaign` (`#0A041A` pill).
   - Filters: Search input, Status filter, Date Range, Sort order.
   - Table Columns: Checkbox, Campaign Name & dispatch toggle, Type badge (`Promotion`, `Stock out`, `Newsletter`, `Automation`), Status pill (`Completed`, `Draft`, `Sending`, `Scheduled`), Audience count, Open %, Click %, Revenue, Progress bar, row actions.
2. **Campaign Detail View (`/campaigns/[id]`)**:
   - Back button `<`, campaign title, `Completed` tag, send time, audience size.
   - Subtabs: `Overview`, `Content`, `Audience`, `Deliverability`.
   - Top KPI cards: Emails Sent, Open Rate, Click Rate, Revenue, Conversion Rate, Unsubscribes.
   - **Top Link Clicked Table**:
     - Columns: `Link URL`, `Clicks`, `Unique Clicks`, `CRT`, `Share`.
     - Filter tabs: `Opens`, `Unique Clicks`, `CRT`, `Share`.
   - Device Breakdown and Top Geographic Locations map.

---

### 4.3 4-Step Guided AI Campaign Creator (`/campaigns/new`)
Matches Image 14:
* **Step 1: Campaign Type**:
  - `Regular Campaign`: One-time email blast to your audience.
  - `Automated Campaign`: Triggered emails based on behavior.
  - `A/B Test Campaign`: Test subject lines or content variations.
* **Step 2: Campaign, Audience & Inbound Callback Setup**:
  - Campaign Name, Campaign Type, From Name, From Email, Reply-To Email.
  - **Inbound Callback Phone Configuration**: Primary phone number (e.g. `+1-888-420-9100`), Extension, and Operating Hours tag (`Live Agents Available 8am-8pm EST`).
  - Tracking toggles: Track Opens, Track Clicks, Enable Revenue Tracking.
  - Audience Selector: `All Subscribers` | `Saved Segment` | `Custom Filter` (Location, Engagement, Signup Source, Activity Date).
  - Reach preview: Estimated Recipients (`38,430`) & Excluded Contacts (`1,210`).
* **Step 3: Content Studio & Local Ollama AI Engine**:
  - Content Source: `Start from Scratch`, `Use Template`, `Upload File` (`.html`, `.md`, `.txt`).
  - Subject Line with emoji picker + Preview Text.
  - **Click-to-Call Phone Component**: High-impact phone banner with 1-tap dial button (`tel:`), operating status, and QR code for desktop readers.
  - Visual blocks: Text, Phone CTA Button, Advisor Bio Card, Image, Divider.
  - **✨ AI Copilot Tab (Ollama Local)**:
    - Connects to `http://localhost:11434` (Ollama models: `llama3`, `mistral`, `qwen2.5`, etc.).
    - Modes: *Generate from Prompt*, *Rewrite Uploaded Copy*, *Generate Spintax / Content Variations* for bulk sending.
  - Live Preview toggle: Desktop vs. Mobile device view with interactive click-to-call button.
* **Step 4: Review, Deliverability Check & Launch**:
  - Campaign summary and Audience metrics.
  - Pre-flight verification badge: `✓ All checks passed! Ready to send` (SPF/DKIM check, spam score analysis, phone number format validation).
  - Schedule options: `Send Now` vs. `Schedule for Later` (Date, Time, Timezone).

---

### 4.4 Leads & Bulk Contact Management (`/leads`)
* **Bulk Upload Modal**:
  - Supports `.csv`, `.xlsx`, `.tsv`, `.txt`.
  - Automatic column mapping: `Email`, `First Name`, `Last Name`, `Phone`, `Company`, `State`.
  - Pre-flight hygiene: Duplicate removal, syntax check, disposable domain filter.
* **Audience List Table**: Search, filter by engagement tier (`High`, `Medium`, `Inactive`), status tags.
* **Segmentation Rules Builder**: Create segments based on engagement, location, or custom tags.

---

### 4.5 Domains & Bulk Sending Engine Settings (`/settings`)
* **Custom Domain Onboarding**:
  - Domain input (e.g. `mail.yourdomain.com`).
  - Live DNS Verification Table:
    - **SPF**: `TXT` | `v=spf1 include:_spf.dispatch.global ~all`
    - **DKIM**: `TXT` | `k=rsa; p=MIGf...`
    - **DMARC**: `TXT` | `v=DMARC1; p=quarantine; pct=100`
    - **MX**: `MX` | `10 feedback.dispatch.global`
    - **Tracking CNAME**: `CNAME` | `cname.dispatch.global`
  - "Verify DNS Records" action button with live lookup simulation.
* **Local Ollama Configuration**:
  - Ollama Host (`http://localhost:11434`), model selection, test ping button.
* **Bulk Sending & Mailbox Fleet Throttling**:
  - SMTP/API relay credentials.
  - Daily sending caps, hourly batch sizes, and warmup ramp stages (Day 1-14).
  - Default Callback Phone Number preset.

---

## 5. State Management & API Architecture

### 5.1 Store Architecture (`Zustand`)
* `useCampaignStore`: Manages campaigns, active blast status, real-time stats, and schedule timeline events.
* `useLeadsStore`: Manages contacts, segments, CSV import history, and subscriber reach counts.
* `useSettingsStore`: Manages sending domains, DNS verification statuses, SMTP relay settings, callback phone presets, and Ollama configuration.

### 5.2 API Routes
* `POST /api/ai/ollama`: Proxies prompts to the local Ollama instance (`http://localhost:11434/api/generate` or `/api/chat`), handling model selection, copy generation, and bulk variations.
* `POST /api/campaigns/blast`: Handles campaign dispatching, tracking initialization, and status transitions.
* `POST /api/dns/verify`: Simulates/executes live DNS record lookups for SPF, DKIM, DMARC, and MX records.

---

## 6. Implementation Stages

1. **Stage 1: Design Tokens, SVG Branding & Floating Navbar**:
   - Implement `DispatchLogo.tsx`, update Tailwind color tokens, and create `<AppNavbar />`.
2. **Stage 2: Overview Dashboard Re-Architecture**:
   - Build the 3-zone layout with Quick Actions, Active Automations, Reputation Score gauge, Top KPIs, Campaign Performance chart, Deliverability Score, and Timeline Schedule.
3. **Stage 3: Campaigns List & Deep-Dive Detail Views**:
   - Implement `/campaigns` data table and `/campaigns/[id]` analytics view with Top Links Clicked.
4. **Stage 4: 4-Step Guided AI Campaign Creator & Callback System**:
   - Implement `/campaigns/new` wizard with Inbound Callback phone support, Click-to-call components, file uploaders, and local Ollama AI copilot.
5. **Stage 5: Leads / CSV Bulk Contact Importer**:
   - Implement `/leads` with drag-and-drop CSV importer, column mapping, and subscriber list.
6. **Stage 6: Domains & Bulk Sending Engine Settings**:
   - Implement `/settings` with live DNS verification, SMTP config, and Ollama connectivity.
7. **Stage 7: Production Build Verification & Automated Testing**:
   - Verify TypeScript compilation, Next.js production build, and end-to-end interactive workflows.

---

## 7. Verification & Success Criteria

1. **Visual Match**: The UI precisely mirrors the Behance design layout, typography, colors, and components.
2. **Interactive Telemetry**: All charts, gauges, filters, tabs, and timelines are fully reactive.
3. **Callback Flow**: Every email template features prominent, mobile-ready click-to-call phone CTAs and desktop QR codes.
4. **Local AI**: The Ollama API route correctly integrates with local Ollama to generate email copy and content variations.
5. **Bulk Uploads**: CSV contact lists and template files upload, parse, and validate without errors.
6. **DNS Readiness**: The settings page displays full SPF/DKIM/DMARC records ready to be wired into real domains.
7. **Production Build**: `npm run build` succeeds with zero errors and clean TypeScript passes.
