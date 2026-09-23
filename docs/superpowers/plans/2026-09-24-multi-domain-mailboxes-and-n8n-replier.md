# Multi-Domain Mailbox Creation & Autonomous Email Generator (n8n) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement multi-domain mailbox provisioning in the Conduit dashboard (API, store, and UI) and build & import an autonomous email generator and replier loop workflow into local n8n.

**Architecture:** 
1. The Next.js API `/api/mailboxes/create` is updated to support batch domain provisioning across Mailcow and Supabase with unified error handling, while `campaign-store` and `ConnectMailboxModal` provide multi-selection and live preview chips.
2. An n8n workflow parses incoming emails, extracts thread context, applies RFC 5322 threading headers (`In-Reply-To`, `References`), invokes OmniRoute (OpenAI-compatible) LLM for human-like persona responses, sends replies via authenticated SMTP on `mx.gateways.global`, and writes audit records to Supabase.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, Mailcow REST API, Supabase PostgreSQL, Docker, n8n, OmniRoute (OpenAI API spec).

**Spec:** `SESSION_HANDOFF.md` (Section 4).

## Global Constraints

- Mailbox default quota is 10240 MB (10 GB pooled quota per mailbox).
- Mailbox initial daily warmup limit is `WARMUP_START_CAP` (20 emails/day), target cap `WARMUP_TARGET_CAP` (150 emails/day).
- All passwords generated cryptographically and stored in Supabase `mailboxes.smtp_password`.
- Threading headers must strictly obey RFC 5322 (`In-Reply-To`, `References`, `Subject: Re: <Original>`).
- Do not commit or deploy uncommitted auth/middleware/token-verify files from the other session.

---

### Task 1: Multi-Domain API Support (`/api/mailboxes/create`)

**Files:**
- Modify: `src/app/api/mailboxes/create/route.ts`
- Test: `src/app/api/mailboxes/create/route.test.ts`

**Interfaces:**
- Consumes: `POST /api/mailboxes/create` with body `{ prefix: string, displayName?: string, domain?: string, domains?: string[] }`
- Produces: JSON response `{ ok: boolean, createdCount: number, mailboxes: Array<{ id, email, domain, ... }>, skipped: Array<{ email, reason }>, failed: Array<{ email, error }>, message?: string }`

- [ ] **Step 1: Write unit test for multi-domain creation**
- [ ] **Step 2: Run test and observe failures**
- [ ] **Step 3: Update `src/app/api/mailboxes/create/route.ts` to support multi-domain loop, quota handling, and batch response**
- [ ] **Step 4: Re-run tests and confirm PASS**

---

### Task 2: Campaign Store & UI Integration

**Files:**
- Modify: `src/lib/campaign-store.ts`
- Modify: `src/components/manage/ConnectMailboxModal.tsx`

**Interfaces:**
- Consumes: Updated `/api/mailboxes/create` batch API
- Produces: Multi-domain selection checkboxes in `ConnectMailboxModal`, live address preview chips, and store state synchronization

- [ ] **Step 1: Update `createGatewayMailbox` in `src/lib/campaign-store.ts` to support `domains: string | string[]`**
- [ ] **Step 2: Update `ConnectMailboxModal.tsx` with domain toggle checkboxes, "Select all active" helper, live address preview chips, and dynamic submit button**
- [ ] **Step 3: Run `npx tsc --noEmit` to verify type safety**

---

### Task 3: Autonomous Email Generator & Replier Workflow in n8n

**Files:**
- Create: `n8n/workflows/gateways-email-replier-and-dialogue.json`

**Interfaces:**
- Consumes: OmniRoute credential `P91QRyVkU6jdSxqI`, mailcow IMAP / SMTP `mx.gateways.global` (ports 993/587)
- Produces: Imported and verified workflow in n8n container (`http://localhost:5678`)

- [ ] **Step 1: Build the complete n8n workflow JSON with IMAP trigger/poller, RFC 5322 header threading, OmniRoute AI node, and SMTP responder**
- [ ] **Step 2: Save workflow to `n8n/workflows/gateways-email-replier-and-dialogue.json`**
- [ ] **Step 3: Import workflow into the running n8n container using `docker exec n8n n8n import:workflow`**
- [ ] **Step 4: Verify workflow import via `docker exec n8n n8n list:workflow`**

---

### Task 4: Full System Verification & Handoff Update

- [ ] **Step 1: Run all unit tests**
- [ ] **Step 2: Run Next.js production build (`npm run build`)**
- [ ] **Step 3: Update `SESSION_HANDOFF.md` with completed implementation details**
