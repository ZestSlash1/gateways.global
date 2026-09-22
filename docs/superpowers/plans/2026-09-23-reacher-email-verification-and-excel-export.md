# Reacher Email Verification & Cleaned Excel Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate self-hosted Reacher email verification into Conduit Dashboard's Leads upload pipeline and provide a 1-click "Download Cleaned Excel" export to eliminate email bounces when sending campaigns.

**Architecture:** A local Reacher Docker container on Hetzner VPS (`gateways-global-mail`) performs live SMTP `RCPT TO` and catch-all checks. Conduit's `/api/leads/preflight` route calls Reacher in throttled batches, normalizes deliverability (`deliverable`, `risky`, `undeliverable`), and `CsvUploadModal` displays hygiene metrics, allows one-click export of a cleaned `.xlsx` workbook, and imports only deliverable leads.

**Tech Stack:** Next.js 16 (App Router), TypeScript, SheetJS (`xlsx`), Node.js `node:test` & `node:assert`, Docker (`reacherhq/backend:latest`).

**Spec:** [docs/superpowers/specs/2026-09-23-reacher-email-verification-and-excel-export-design.md](file:///g:/gateways.global/conduit-dashboard/docs/superpowers/specs/2026-09-23-reacher-email-verification-and-excel-export-design.md)

## Global Constraints

- Do NOT break existing CSV / XLSX parsing, suppression checks, or leads importing.
- Graceful failover: If Reacher is offline, unavailable, or times out, fail back to DNS MX + typo + suppression checks without throwing errors.
- Never expose Reacher publicly; bind strictly to `127.0.0.1:8085:8080`.
- Socket timeouts on live SMTP queries capped at 6 seconds.
- Concurrency capped at 10 simultaneous checks.

---

### Task 1: Reacher Server Client (`src/lib/server/reacher-client.ts`)

**Files:**
- Create: `src/lib/server/reacher-client.ts`
- Test: `src/lib/server/reacher-client.test.ts`

**Interfaces:**
- Produces:
  ```typescript
  export type ReacherReachability = 'safe' | 'risky' | 'invalid' | 'unknown'

  export interface ReacherVerificationResult {
    email: string
    reachability: ReacherReachability
    isDeliverable: boolean
    isCatchAll: boolean
    isDisposable: boolean
    isRoleAccount: boolean
    bounceReason: string
  }

  export async function checkEmailWithReacher(
    email: string,
    reacherUrl?: string,
    timeoutMs?: number
  ): Promise<ReacherVerificationResult>

  export async function batchVerifyWithReacher(
    emails: string[],
    reacherUrl?: string,
    concurrency?: number
  ): Promise<ReacherVerificationResult[]>
  ```

- [ ] **Step 1: Write the failing unit tests for Reacher client**

Create `src/lib/server/reacher-client.test.ts` with tests for:
1. `is_reachable: "safe"` maps to `reachability: 'safe'`, `isDeliverable: true`, reason "Mailbox confirmed".
2. `is_reachable: "invalid"` maps to `reachability: 'invalid'`, `isDeliverable: false`, reason "Mailbox does not exist (550)".
3. `is_reachable: "risky"` with `is_catch_all: true` maps to `reachability: 'risky'`, reason "Catch-all domain".
4. Network timeout or error gracefully falls back to `reachability: 'unknown'`, reason "Connection timed out or blocked".
5. Batch verification processes up to N emails concurrently.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/server/reacher-client.test.ts`
Expected: FAIL with "Cannot find module reacher-client"

- [ ] **Step 3: Implement `src/lib/server/reacher-client.ts`**

Implement `checkEmailWithReacher` and `batchVerifyWithReacher` using `fetch` with `AbortSignal.timeout(6000)` and chunked concurrency (batch of 10).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/lib/server/reacher-client.test.ts`
Expected: PASS

- [ ] **Step 5: Commit Task 1**

```bash
git add src/lib/server/reacher-client.ts src/lib/server/reacher-client.test.ts
git commit -m "feat(leads): add reacher server client and batch verification"
```

---

### Task 2: Contact Model Updates & Cleaned Excel Export Utility

**Files:**
- Modify: `src/lib/csv-importer.ts`
- Test: `src/lib/csv-importer.test.ts`

**Interfaces:**
- Consumes: `ContactRecord`, `ParseResult` from `src/lib/csv-importer.ts`
- Produces:
  ```typescript
  export type ContactStatus =
    | 'valid'
    | 'deliverable'
    | 'risky'
    | 'undeliverable'
    | 'unverifiable'
    | 'invalid-syntax'
    | 'duplicate'
    | 'likely-typo-domain'
    | 'no-mail-server'
    | 'already-suppressed'

  export function exportCleanedWorkbook(
    contacts: ContactRecord[],
    originalFilename?: string
  ): void
  ```

- [ ] **Step 1: Write failing tests for Excel export data generator**

In `src/lib/csv-importer.test.ts`:
1. Test that contacts with deliverable, risky, and undeliverable statuses generate appropriate export rows with `Verification Status`, `Bounce Risk Reason`, and `Safe to Send`.
2. Test that `buildResultFromRows` still correctly parses valid, invalid-syntax, and duplicate records without regression.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: FAIL with missing types/functions.

- [ ] **Step 3: Implement model changes and `exportCleanedWorkbook` in `src/lib/csv-importer.ts`**

1. Extend `ContactStatus` and `ContactRecord` with deliverability fields:
   - `bounceReason?: string`
   - `isCatchAll?: boolean`
   - `isDisposable?: boolean`
   - `isRoleAccount?: boolean`
2. Update `ParseResult` to include `deliverable: number`, `risky: number`, `undeliverable: number`.
3. Add `buildCleanedSheetData(contacts: ContactRecord[])` helper and `exportCleanedWorkbook(contacts: ContactRecord[], originalFilename?: string)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: PASS

- [ ] **Step 5: Commit Task 2**

```bash
git add src/lib/csv-importer.ts src/lib/csv-importer.test.ts
git commit -m "feat(leads): update contact statuses and add cleaned excel export utility"
```

---

### Task 3: Preflight Route Integration (`src/app/api/leads/preflight/route.ts`)

**Files:**
- Modify: `src/app/api/leads/preflight/route.ts`
- Test: `src/app/api/leads/preflight/route.test.ts`

**Interfaces:**
- Consumes: `batchVerifyWithReacher` from `src/lib/server/reacher-client.ts`
- Produces:
  Updated JSON payload response from `POST /api/leads/preflight`:
  ```json
  {
    "results": [...],
    "suppressed": [...],
    "mailboxVerifications": [
      {
        "email": "user@example.com",
        "reachability": "safe",
        "isDeliverable": true,
        "isCatchAll": false,
        "isDisposable": false,
        "isRoleAccount": false,
        "bounceReason": "Mailbox confirmed"
      }
    ],
    "reacherActive": true
  }
  ```

- [ ] **Step 1: Write test for preflight route with mailbox verification**

Create `src/app/api/leads/preflight/route.test.ts`:
1. Verify preflight returns `mailboxVerifications` when `REACHER_API_URL` is configured.
2. Verify preflight falls back gracefully when `REACHER_API_URL` is omitted or throws, keeping existing MX and suppression results intact.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/app/api/leads/preflight/route.test.ts`
Expected: FAIL

- [ ] **Step 3: Update `src/app/api/leads/preflight/route.ts`**

1. Read `REACHER_API_URL` from `process.env.REACHER_API_URL`.
2. Filter candidate emails (those whose domains are `ok` and not in `suppressed`).
3. If `REACHER_API_URL` is set, call `batchVerifyWithReacher(candidateEmails, REACHER_API_URL)`.
4. Wrap in try/catch so any Reacher failure falls back gracefully to standard preflight without breaking existing behavior.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/app/api/leads/preflight/route.test.ts`
Expected: PASS

- [ ] **Step 5: Commit Task 3**

```bash
git add src/app/api/leads/preflight/route.ts src/app/api/leads/preflight/route.test.ts
git commit -m "feat(leads): integrate reacher mailbox verification in preflight api"
```

---

### Task 4: Connect `applyDomainAudit` in `src/lib/csv-importer.ts`

**Files:**
- Modify: `src/lib/csv-importer.ts`
- Test: `src/lib/csv-importer.test.ts`

**Interfaces:**
- Consumes: Preflight API response with `mailboxVerifications`.
- Produces: Updated `ParseResult` with reclassified `deliverable`, `risky`, and `undeliverable` contacts.

- [ ] **Step 1: Write tests for `applyDomainAudit` with mailbox verification**

In `src/lib/csv-importer.test.ts`:
1. Test that contacts verified as `safe` are classified as `deliverable`.
2. Test that contacts verified as `invalid` are classified as `undeliverable` with reason.
3. Test that contacts verified as `risky` are classified as `risky` with catch-all/role note.
4. Test that suppression still takes precedence over mailbox check.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: FAIL

- [ ] **Step 3: Update `applyDomainAudit` in `src/lib/csv-importer.ts`**

Map `mailboxVerifications` into contact statuses:
- If suppressed &rarr; `already-suppressed`
- If no mail server &rarr; `no-mail-server`
- If typo domain &rarr; `likely-typo-domain`
- If mailbox verified:
  - `safe` &rarr; `deliverable`
  - `risky` &rarr; `risky`
  - `invalid` &rarr; `undeliverable`
  - `unknown` &rarr; `unverifiable`
- Increment respective counters in `ParseResult`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Expected: PASS

- [ ] **Step 5: Commit Task 4**

```bash
git add src/lib/csv-importer.ts src/lib/csv-importer.test.ts
git commit -m "feat(leads): reclassify contacts with reacher mailbox audit results"
```

---

### Task 5: UI & Excel Export in `CsvUploadModal.tsx`

**Files:**
- Modify: `src/components/leads/CsvUploadModal.tsx`

**Interfaces:**
- Consumes: `ParseResult`, `exportCleanedWorkbook` from `src/lib/csv-importer.ts`
- Produces: Interactive modal with Deliverable / Risky / Undeliverable badges, progress messaging, "Download Cleaned Excel" button, and safe import hand-off.

- [ ] **Step 1: Update Metrics Grid & Category Inspections**

1. Add metrics cards for Deliverable (Green), Risky (Amber), and Undeliverable (Red).
2. Add expandable inspection sections for `risky` (with "Include anyway" checkbox) and `undeliverable` (displaying exact bounce reason: `Mailbox doesn't exist 550`, `Disposable`, `Dead MX`).
3. Update `OVERRIDABLE_STATUSES` to include `risky`.

- [ ] **Step 2: Add "Download Cleaned Excel" Button**

1. Add secondary button:
   ```tsx
   <button
     type="button"
     onClick={() => parseResult && exportCleanedWorkbook(parseResult.contacts, file?.name)}
     className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full"
   >
     <Download className="w-3.5 h-3.5 mr-1.5" />
     Download Cleaned Excel
   </button>
   ```
2. Disable when parsing/auditing or when 0 rows parsed.

- [ ] **Step 3: Update Import Logic to Protect Deliverability**

1. `importableCount` counts `c.status === 'deliverable' || (c.status === 'valid' && !parseResult.hasMailboxAudit) || overriddenIncludes.has(c.id)`.
2. Excludes hard bounces (`undeliverable`, `no-mail-server`, `invalid-syntax`, `already-suppressed`).
3. Verify accessibility and responsive layout.

- [ ] **Step 4: Run test suite & build check**

Run: `npx tsx --test src/lib/csv-importer.test.ts`
Run: `npm run build`
Expected: Zero build or TypeScript errors.

- [ ] **Step 5: Commit Task 5**

```bash
git add src/components/leads/CsvUploadModal.tsx
git commit -m "feat(leads): add cleaned excel export button and deliverability metrics to upload modal"
```

---

### Task 6: Full Verification & VPS Instructions

**Files:**
- Modify: `SESSION_HANDOFF.md` (document Reacher container and deploy steps)

- [ ] **Step 1: Run full test suite**

Run: `npx tsx --test src/lib/csv-importer.test.ts src/lib/server/reacher-client.test.ts src/lib/server/domain-mx-check.test.ts`
Expected: All tests pass.

- [ ] **Step 2: Run production Next.js build**

Run: `npm run build`
Expected: Production build succeeds cleanly.

- [ ] **Step 3: Update `SESSION_HANDOFF.md` with Reacher instructions**

Document the Docker run command and `.env.local` configuration for VPS deployment.

- [ ] **Step 4: Commit Task 6**

```bash
git add SESSION_HANDOFF.md
git commit -m "docs: document reacher container configuration in handoff notes"
```
