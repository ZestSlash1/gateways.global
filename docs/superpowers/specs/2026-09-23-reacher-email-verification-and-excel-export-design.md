# Technical Design Specification: Reacher Email Verification & Cleaned Excel Export

- **Product**: Conduit Dashboard (Dispatch)
- **Document Date**: 2026-09-23
- **Status**: Approved for Planning
- **Goal**: Enable zero-bounce validation for Excel (`.xlsx`, `.xls`) and CSV lead lists via self-hosted Reacher container, with client-side cleaned Excel export and automated preflight hygiene.

---

## 1. Executive Summary & Problem Statement

Sending bulk email campaigns to unverified email addresses leads to hard bounces (`550 User Unknown`), high spam complaint rates, and degraded domain/IP sending reputation.

While Conduit Dashboard currently checks for syntax errors, duplicates, DNS MX records, typo domains, and suppression lists, **it does not perform live mailbox-level verification**. A domain can have perfectly valid MX records while a specific mailbox (`user123@domain.com`) does not exist.

To solve this completely at **$0 recurring cost**, we integrate the open-source **Reacher** email verification engine running in a local Docker container on the Hetzner CX33 VPS (`gateways-global-mail`). We also add a 1-click **"Download Cleaned Excel"** export feature directly to the Leads bulk importer modal so operators can clean lists and use them anywhere.

---

## 2. System Architecture

```
┌────────────────────────────────────────────────────────┐
│ Hetzner VPS (gateways-global-mail)                     │
│                                                        │
│  ┌──────────────────────┐      ┌─────────────────────┐ │
│  │   Conduit Dashboard  │      │   Reacher Engine    │ │
│  │   (Next.js App)      │─────▶│   (Docker Container)│ │
│  │   Port: 3100         │ HTTP │   Port: 8085 (local)│ │
│  └──────────────────────┘      └─────────────────────┘ │
│              ▲                            │            │
│              │                            ▼            │
│       Browser / Operator        Direct SMTP / DNS      │
│      (Excel Upload/Export)      probes to remote MX    │
└────────────────────────────────────────────────────────┘
```

### 2.1 Reacher Docker Deployment
- **Image**: `reacherhq/backend:latest`
- **Host Binding**: `127.0.0.1:8085:8080` (strictly bound to localhost, internal only, avoiding port 8080 used by Mailcow)
- **Environment**:
  - `HELLO_NAME=gateways.global` (identifies the SMTP client per RFC 5321)
- **Restart Policy**: `unless-stopped`

### 2.2 Conduit Configuration
- `.env.local` setting:
  ```env
  REACHER_API_URL="http://127.0.0.1:8085"
  ```
- If `REACHER_API_URL` is omitted or the container is unreachable, the system gracefully fails open/back to built-in DNS MX + typo + suppression checks without crashing or blocking the user.

---

## 3. Data Models & Verification Statuses

### 3.1 Contact Status Hierarchy
The contact model in `src/lib/csv-importer.ts` will support deliverability classifications:

| Status | Category | Description | Safe to Send? |
| :--- | :--- | :--- | :--- |
| `deliverable` | Deliverable | Reacher confirmed mailbox exists via SMTP `250 OK` | **YES** |
| `risky` | Risky | Domain is a Catch-All, or address is a generic role account (`admin@`, `info@`) | Conditional (User toggle) |
| `undeliverable` | Undeliverable | Mailbox does not exist (`550`), dead MX, disposable provider, or invalid syntax | **NO** (Bounces) |
| `unverifiable` | Unknown | Remote mail server timed out or blocked SMTP probe | Conditional (Fail-open) |
| `already-suppressed` | Suppressed | Matches prior unsubs/bounces in Conduit/Listmonk | **NO** |
| `duplicate` | Duplicate | Repeated in the same sheet | **NO** |

### 3.2 Extended Contact Record
```typescript
export interface ContactRecord {
  id: string
  email: string
  firstName?: string
  lastName?: string
  phone?: string
  company?: string
  state?: string
  status: ContactStatus
  bounceReason?: string
  isCatchAll?: boolean
  isDisposable?: boolean
  isRoleAccount?: boolean
  typoOf?: string
  engagementTier: 'High' | 'Medium' | 'Inactive'
}
```

---

## 4. Backend Services & API Design

### 4.1 Server Client (`src/lib/server/reacher-client.ts`)
- Implements `checkEmailWithReacher(email: string, timeoutMs = 6000)`:
  - Calls `POST ${REACHER_API_URL}/v0/check` with `{ to_email: email }`.
  - Normalizes Reacher response:
    - `is_reachable: "safe"` &rarr; `status: "deliverable"`, `bounceReason: "Mailbox confirmed"`
    - `is_reachable: "risky"` &rarr; `status: "risky"`, `bounceReason: isCatchAll ? "Catch-all domain" : "Role-based account"`
    - `is_reachable: "invalid"` &rarr; `status: "undeliverable"`, `bounceReason: "Mailbox does not exist (550)"`
    - `is_reachable: "unknown"` &rarr; `status: "unverifiable"`, `bounceReason: "Server connection timed out or blocked"`
- Concurrency limiter: Batch processing with `p-limit` or chunking (10 parallel requests) to avoid overwhelming sockets.

### 4.2 Preflight Endpoint Enhancement (`src/app/api/leads/preflight/route.ts`)
- Accepts optional `verifyMailboxes: boolean` (defaults to `true` when `REACHER_API_URL` is set).
- Workflow:
  1. Deduplicate domains and emails.
  2. Run fast DNS MX and typo checks on unique domains.
  3. Run suppression list lookup on all candidate emails.
  4. For candidate emails passing domain and suppression checks, call Reacher in controlled batches.
  5. Return aggregated results with mailbox deliverability breakdown.

---

## 5. UI & Excel Export in `CsvUploadModal.tsx`

### 5.1 Real-time Progress & Audit Summary
- When an Excel (`.xlsx`, `.xls`) or CSV file is dropped, local syntax & dedup run immediately.
- Preflight verification begins automatically:
  - Display progress indicator: `"Verifying mailboxes: X / Y completed..."`.
  - Display updated summary badges:
    - **Deliverable** (Green badge, count)
    - **Risky / Catch-All** (Amber badge, count, collapsible details with "Include anyway" override)
    - **Undeliverable** (Red badge, count, reason breakdown)
    - **Suppressed / Duplicates** (Muted badge, count)

### 5.2 Cleaned Excel Export (`exportCleanedWorkbook`)
- Add a prominent secondary button: **"Download Cleaned Excel"** (`.xlsx`).
- Uses the existing `xlsx` library client-side:
  - Generates a new workbook with all original headers and columns.
  - Appends three new columns:
    1. `Verification Status` (`Deliverable` | `Risky` | `Undeliverable` | `Suppressed`)
    2. `Bounce Risk Reason` (e.g. `Mailbox confirmed`, `550 User Unknown`, `Catch-all domain`, `No MX`)
    3. `Safe to Send` (`YES` | `NO` | `RISKY`)
  - Auto-names file: `cleaned_<original_filename>_<timestamp>.xlsx`.

### 5.3 Import Safeguard
- Only contacts marked `deliverable` (plus any `risky` contacts explicitly toggled with "Include anyway") are imported into the database.
- Bounced, dead, and suppressed contacts are excluded automatically.

---

## 6. Error Handling & Resilience

1. **Reacher Down / Local Dev**:
   - If Reacher fails to respond within 6 seconds or returns 5xx, the API logs a warning and marks mailbox check as `unverifiable` (falling open to DNS MX status).
   - An advisory alert is shown in the UI: `"Mailbox verification unavailable; fell back to DNS MX & hygiene checks."`
2. **Rate Limits & Sockets**:
   - Concurrency is throttled to 10 simultaneous checks.
   - Sockets use strict 6-second timeouts.
3. **Large Excel Files**:
   - Files with up to 5,000 leads process in streaming chunks of 25–50 contacts to maintain browser responsiveness.

---

## 7. Testing & Verification Plan

### 7.1 Automated Tests
- `src/lib/server/reacher-client.test.ts`: Test parsing of Reacher JSON responses (`safe`, `risky`, `invalid`, `unknown`, network error, timeout).
- `src/lib/csv-importer.test.ts`: Test parsing of `.xlsx` binary buffers, contact status assignment, and export workbook generation.
- `src/app/api/leads/preflight/route.test.ts`: Test preflight endpoint with and without Reacher enabled.

### 7.2 Manual Verification
- Test uploading an `.xlsx` file containing:
  - Known valid email
  - Non-existent mailbox on a valid domain (e.g., `invaliduser9998877@gmail.com`)
  - Dead domain (no MX)
  - Disposable email
  - Duplicate email
- Verify metrics grid accurately reflects counts.
- Click **"Download Cleaned Excel"** and verify exported file opens in Excel with audit columns intact.
- Verify only deliverable leads are imported into the Leads list.
