# OpenDots Enhancements Design Specification

**Date:** 2026-10-05  
**Topic:** OpenDots Cloud Fallback Chain, Health Banner, Paid Model Warning, and Automation Templates  
**Status:** Approved  

---

## 1. Overview & Goals

This specification details four key enhancements to OpenDots and the Conduit `/agents` interface:
1. **Cloud Fallback Chain**: Allow `OPENDOTS_FALLBACK_MODEL` to define a sequence of fallback models (e.g. `bonsai::bonsai-2-27b,openai::gpt-4o-mini`) so that if the primary home PC model is offline or unreachable, turns cycle cleanly to secondary local or cloud providers without breaking turns.
2. **Home PC Health / Offline Banner**: Give operators immediate visual indication on `/agents` if home PC services (OmniRoute / Bonsai) are offline, indicating whether Dots are answering via cloud fallback or currently unable to answer.
3. **Paid Model Indicator**: Expose model pricing metadata from OmniRoute in the model catalog and display a `[Paid]` badge with confirmation warning in the Dot model selector.
4. **Automation Templates**: Provide 1-click preset templates in the Automations tab for common email operations: Daily Deliverability Check, Bounce & Ramp Watch, and Weekly Operations Summary.
5. **Post-Implementation Comprehensive Audit**: Full review of Visual, Security, and Backend health.

---

## 2. Architecture & Components

### 2.1 Backend: Fallback Chain (`model-sources.ts`)
- **Config parsing**: In `loadModelSetup()`, parse `env.OPENDOTS_FALLBACK_MODEL` by splitting on commas (`,`).
  - Resolve each token with `choose()`.
  - Return `fallbacks: ModelChoice[]` in `ModelSetup` (preserving `fallback` for backward compatibility pointing to `fallbacks[0]`).
- **Fetch dispatcher**: Update `createModelFetch(primary: ModelChoice, fallbacks: ModelChoice[] = [], options)`:
  - If the primary request fails with a retryable status (`shouldFallBack`: undefined/network error, 408, 429, >= 500), iterate sequentially through `fallbacks`.
  - Replay request body with the fallback's model id and bearer token.
  - Stop on the first successful response or first non-retryable 4xx error.
  - Log retry attempts via `log(...)`.
- **Cloud Fallback Provider**:
  - The existing `openai` source can be configured via `OPENAI_BASE_URL` and `OPENAI_API_KEY` (e.g., OpenAI, OpenRouter, Groq).
  - Leave environment templates ready with clear documentation in `.env.example` and server notes.

### 2.2 Backend: Model Catalog Pricing (`model-sources.ts`)
- Extend `CatalogModel` interface with `isPaid?: boolean` and optional `pricing?: { prompt?: string; completion?: string }`.
- When reading OmniRoute models from `/models`:
  - Inspect model metadata: check for `pricing` or non-zero rates. If `pricing` has non-zero rates or model ID is not under `free/` / `auto/best-free`, flag `isPaid: true`.
- Pass through `/api/conduit/models` so Conduit UI receives `isPaid`.

### 2.3 Frontend: Health Banner (`src/app/agents/page.tsx`)
- Inspect `catalog.sources` received from `/api/conduit/models`.
- Determine whether home PC sources (`omniroute`, `bonsai`) have `ok === false`.
- If home PC sources are unreachable:
  - If a fallback is configured and healthy (e.g. `openai` cloud fallback): display an amber alert banner:
    *"Home PC is offline. OpenDots is operating on fallback [model]."*
  - If no healthy fallback exists: display a rose alert banner:
    *"Home PC is offline and no fallback is online. Dots cannot answer turns."*

### 2.4 Frontend: Paid Model Warning (`DotEditor.tsx`)
- When listing models in `DotEditor.tsx`, render a `[Paid]` badge next to any model with `isPaid === true`.
- If a user selects a paid model, render an inline amber callout note:
  *"Note: Selecting this model incurs API charges on the provider account."*

### 2.5 Frontend: Automation Templates (`AutomationsPanel.tsx`)
- Provide 3 pre-built automation templates:
  1. **Daily Deliverability Check**:
     - Title: `Daily Deliverability Audit`
     - Prompt: `Read the Conduit overview, mailbox warmup caps, and recent bounce events. Report any mailbox issues or deliverability warnings.`
     - Interval: Every day (`86400` s)
  2. **Bounce & Ramp Watch**:
     - Title: `Bounce & Ramp Guard`
     - Prompt: `Check send stats and audit logs for bounce spikes, warmup holds, or domain rate limits. Propose a campaign pause if bounce thresholds are exceeded.`
     - Interval: Every 6 hours (`21600` s)
  3. **Weekly Operations Summary**:
     - Title: `Weekly Operations Summary`
     - Prompt: `Generate a weekly summary of campaigns, total sent emails, deliverability health, and domain warmup progress across all sending domains.`
     - Interval: Every week (`604800` s)
- Add a "Use Template" dropdown or button group in the "New Automation" form to pre-populate the title, prompt, and interval.

---

## 3. Error Handling & Edge Cases
- **Empty or invalid fallback items**: Handled gracefully with warning logs without failing startup.
- **Mid-stream failure**: Handled per design (streamed response cannot be restarted; fallback occurs only if headers timeout or initial HTTP status is retryable).
- **Dark mode support**: All new banner and badge components must adhere to Tailwind classes supporting both light and dark backgrounds (`neon.css` / dark theme).
- **RBAC**: Admin vs Operator permissions are maintained.

---

## 4. Verification & Testing
- Unit tests in `services/opendots-overlay/tests/model-sources.test.ts` for fallback chaining and pricing flag extraction.
- Unit tests in `src/app/api/agents/` and Next.js typegen.
- Browser test of `/agents` tabs: Banner rendering, model selection, template populating.
- Post-implementation audit across Visual, Security, and Backend.
