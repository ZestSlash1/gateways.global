# OpenDots Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a cloud fallback chain for OpenDots, home PC health banner on `/agents`, paid model indicator and warning in the model picker, 1-click automation templates, and conduct a full Visual/Security/Backend audit.

**Architecture:** Extend OpenDots overlay model loader and fetch proxy to handle multiple fallbacks and pricing metadata; update Conduit's `/agents` UI components to show connection health, pricing notices, and operational automation templates.

**Tech Stack:** TypeScript, Node.js, Hono (OpenDots overlay), Next.js 15, React, Tailwind CSS, Lucide Icons.

**Spec:** `docs/superpowers/specs/2026-10-05-opendots-enhancements-design.md`

## Global Constraints

- Never commit secrets or tailnet URLs into git.
- Preserve upstream OpenDots cleanly via patches and overlay files (`services/opendots-overlay/`).
- Do not overwrite uncommitted server-side Conduit files during deployment.
- Maintain RBAC: Admins can edit/configure; Operators can read and run; Viewers are gated.
- Ensure all UI changes render properly in both light and dark modes.

---

### Task 1: Cloud Fallback Chain in OpenDots Overlay

**Files:**
- Modify: `services/opendots-overlay/src/server/model-sources.ts`
- Modify: `services/opendots-overlay/src/server/dot-models.ts`
- Test: `services/opendots-overlay/tests/model-sources.test.ts`

**Interfaces:**
- Consumes: `ModelChoice`, `ModelSetup`, `shouldFallBack`
- Produces: `createModelFetch(primary: ModelChoice, fallbacks?: ModelChoice[] | ModelChoice, options?: ModelFetchOptions)`

- [ ] **Step 1: Write failing test for fallback chain in `services/opendots-overlay/tests/model-sources.test.ts`**
Add test case verifying that `createModelFetch` tries primary -> fallback 1 -> fallback 2 when errors are retryable, and returns fallback 2's response.

- [ ] **Step 2: Run test to verify it fails**
Run: `npm --prefix services/.opendots-build test` (or `npx tsx --test services/opendots-overlay/tests/model-sources.test.ts`)
Expected: Fail because `createModelFetch` only accepts a single fallback.

- [ ] **Step 3: Implement fallback chain in `model-sources.ts` and `dot-models.ts`**
  - Update `ModelSetup` to include `fallbacks: ModelChoice[]`.
  - In `loadModelSetup`, split `env.OPENDOTS_FALLBACK_MODEL` by `,` and parse each model choice.
  - In `createModelFetch`, normalize `fallbacks` to an array and loop through them sequentially on retryable failures.
  - In `dot-models.ts`, update `resolve()` to pass remaining candidate fallbacks.

- [ ] **Step 4: Run tests to verify they pass**
Run: `npx tsx --test services/opendots-overlay/tests/model-sources.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit changes**
Run: `git commit -m "feat(opendots): support fallback model chain in model-sources"`

---

### Task 2: Model Pricing & Paid Model Warning

**Files:**
- Modify: `services/opendots-overlay/src/server/model-sources.ts`
- Modify: `src/components/agents/agents-api.ts`
- Modify: `src/components/agents/DotEditor.tsx`
- Test: `services/opendots-overlay/tests/model-sources.test.ts`

**Interfaces:**
- Consumes: `ListedModel` from `/v1/models`
- Produces: `CatalogModel.isPaid?: boolean`

- [ ] **Step 1: Write test for pricing detection in `model-sources.test.ts`**
Verify that models with non-zero pricing or non-free prefix are marked `isPaid: true`.

- [ ] **Step 2: Implement pricing detection in `model-sources.ts`**
Add `isPaid?: boolean` to `CatalogModel`. In `modelCatalog()`, check OmniRoute model metadata (e.g. `pricing` object with non-zero cost or model id not containing `free`).

- [ ] **Step 3: Update `agents-api.ts` and `DotEditor.tsx`**
  - Add `isPaid?: boolean` to `CatalogModel` in `src/components/agents/agents-api.ts`.
  - In `DotEditor.tsx`, display a `[Paid]` badge next to paid models in the `<select>`.
  - Add an inline warning banner below the model selector when a paid model is selected.

- [ ] **Step 4: Verify typecheck & tests pass**
Run: `npx tsc --noEmit` and `npx tsx --test services/opendots-overlay/tests/model-sources.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit changes**
Run: `git commit -m "feat(agents): add paid model detection and UI warning in model picker"`

---

### Task 3: Home PC Offline / Health Banner on `/agents`

**Files:**
- Modify: `src/app/agents/page.tsx`
- Test: `src/app/api/agents/agents-routes.test.ts`

- [ ] **Step 1: Implement health inspection in `src/app/agents/page.tsx`**
  - Inspect `catalog.sources` for `omniroute` and `bonsai`.
  - If both are offline (`ok === false`):
    - Check if a cloud fallback (e.g. `openai`) is online.
    - If yes: display an amber banner stating: *"Home PC is offline. OpenDots is operating on cloud fallback [model]."*
    - If no: display a rose banner stating: *"Home PC is offline and no fallback is reachable. OpenDots cannot answer turns."*

- [ ] **Step 2: Verify visually and run test suite**
Run: `npx tsc --noEmit` and verify route rendering.

- [ ] **Step 3: Commit changes**
Run: `git commit -m "feat(agents): add home PC offline health banner on /agents"`

---

### Task 4: Automation Templates

**Files:**
- Modify: `src/components/agents/AutomationsPanel.tsx`

- [ ] **Step 1: Add template definitions in `AutomationsPanel.tsx`**
Add `TEMPLATES` array with:
  1. Daily Deliverability Audit (daily, 86400s)
  2. Bounce & Ramp Guard (every 6h, 21600s)
  3. Weekly Operations Summary (every week, 604800s)

- [ ] **Step 2: Add template selector UI in `AutomationsPanel.tsx`**
Add a "Quick Templates" dropdown or button pills in the "New Automation" card that auto-fills Title, Prompt, and Interval.

- [ ] **Step 3: Verify typecheck and tests**
Run: `npx tsc --noEmit`
Expected: PASS with 0 errors.

- [ ] **Step 4: Commit changes**
Run: `git commit -m "feat(agents): add quick automation templates to AutomationsPanel"`

---

### Task 5: Full Audit & Deploy

**Files:**
- Build and verify: `scripts/opendots/deploy.sh`
- Perform full review: Visual, Security, Backend

- [ ] **Step 1: Re-generate and verify OpenDots build**
Run: `bash scripts/opendots/prepare.sh` and run OpenDots tests.

- [ ] **Step 2: Run Conduit test suite**
Run: `npx next typegen && npx tsc --noEmit && npx tsx --conditions=react-server --test src/lib/server/agent-bridge.test.ts src/app/api/agents/agents-routes.test.ts src/middleware.test.ts`

- [ ] **Step 3: Deploy to production server**
Deploy the updated OpenDots overlay and Conduit dashboard files to `gateways-global-mail`.

- [ ] **Step 4: Conduct comprehensive Visual, Security, and Backend audit**
Document audit findings and recommendations for the user.
