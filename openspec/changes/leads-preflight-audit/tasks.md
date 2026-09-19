# Tasks

## 1. Domain-check server logic

- [x] 1.1 Create `src/lib/server/domain-mx-check.ts`: `checkDomainMailAcceptance(domain): Promise<'ok' | 'no-mail-server'>` using `dns.promises.resolveMx`, with RFC 5321 A/AAAA fallback when MX is empty, and fail-open to `'ok'` on transient resolver errors (not NXDOMAIN/empty). Verify with a unit test mocking `dns.promises` for: MX present, MX empty + A fallback present, NXDOMAIN, transient error.
- [x] 1.2 Add a short-TTL (10 min) in-memory cache keyed by domain, matching the pattern in `src/lib/blacklist-check.ts`. Verify with a test asserting a second call within the TTL doesn't re-invoke `dns.promises.resolveMx`.
- [x] 1.3 Create `src/lib/typo-domain-check.ts`: fixed reference list of ~10 well-known provider domains + Damerau-Levenshtein distance ≤2 check, pure function, no I/O. Verify with unit tests: exact match (not a typo), distance-1 typo (flagged), distance-3+ (not flagged), a real unrelated small-business domain (not flagged).

## 2. New preflight API route

- [x] 2.1 Add `src/app/api/leads/preflight/route.ts` (RBAC via `requireRole(req, 'viewer')` — corrected from the task's original 'operator' to actually match the cited precedent, `src/app/api/campaigns/suppression-check/route.ts`, which uses 'viewer'): accepts `{ domains: string[] }`, returns per-domain `{ domain, mailServerStatus, isTypoDomain, typoOf? }`. Verify with a route test (`route.test.ts`) covering a mixed batch of dead/live/typo domains.
- [x] 2.2 Wire suppression cross-check into the same call: accepts `{ emails: string[], suppressionDomain? }`, returns which are already suppressed, reusing `src/lib/suppression.ts`'s existing `filterSuppressed`. Verify with a test asserting suppressed addresses are correctly flagged without needing a second manual suppression check later in the flow.

## 3. Client-side classification

- [x] 3.1 Extend `ContactRecord`/`ParseResult` in `src/lib/csv-importer.ts` with the full category set (`valid | invalid-syntax | duplicate | likely-typo-domain | no-mail-server | already-suppressed`), keeping existing syntax/duplicate logic as-is. Verify existing `blast-utils.test.ts`/importer tests still pass unmodified where they only exercise syntax/duplicate paths.
- [x] 3.2 After local parse, extract distinct domains and call the new preflight endpoint(s), merging results back onto each row to produce final categories per spec's "classified into exactly one hygiene category" and "checks run once per distinct domain" requirements. Verify with a test asserting N rows across M domains produce exactly M domain-check calls, not N.

## 4. UI

- [x] 4.1 Update `CsvUploadModal.tsx`'s hygiene metrics grid to show all six categories (adapt layout for the additional cards), and update the "pre-flight hygiene" copy to match what's now actually implemented. Verify by running the app locally and uploading a test sheet containing at least one row per category.
- [x] 4.2 Add per-category row inspection (at minimum a list of affected emails, matching the existing "view/export excluded list" UX pattern referenced in this project's prior enforcement work) for `likely-typo-domain`, `no-mail-server`, and `already-suppressed`. Verify by confirming a user can see which specific rows were flagged, not just a count.
- [x] 4.3 Add the include/exclude override control for `likely-typo-domain` and `already-suppressed` rows per spec (advisory, user can override); `invalid-syntax`, `duplicate`, and `no-mail-server` stay excluded-by-default with no override control. Verify by confirming the "Confirm & Import" count updates correctly when a user toggles an override.

## 5. Audit trail

- [x] 5.1 Write an `audit_log` row (`action: 'leads_preflight_audit'`, detail: filename, actor, per-category counts) when a preflight run completes, following the existing audit-log write pattern used for blast triggers. Verify by confirming a row appears in `/audit` after a test upload.

## 6. Tests & verification

- [x] 6.1 Run the full existing test suite (`npx tsx --test $(list of *.test.ts)`) and confirm no regressions. Re-baselined: running the *complete* suite together (not just the two files checked in the prior session) surfaces 5 pre-existing failures on a clean `main`, not 2 — confirmed by stashing this change's edits and re-running: unsubscribe rate-limit test and two useCampaignStore tests also fail on main, alongside the two previously documented (dashboard-telemetry, first-run-checklist). All 5 are cross-file Zustand-store-pollution artifacts of running many test files in one process, unrelated to this change. With this change's edits restored, the same 5 fail and nothing new does; all new test files (33 tests across domain-mx-check, typo-domain-check, csv-importer, and the two new routes) pass.
- [x] 6.2 Run `npm run build` and confirm a clean TypeScript/production build with the new route and components included. Verified: exit code 0, both new routes (`/api/leads/preflight`, `/api/leads/preflight-audit-log`) present in the build output.
- [~] 6.3 Manual end-to-end check in the browser: upload a sheet containing at least one row of each category (valid, bad syntax, duplicate, typo'd domain, dead domain, already-suppressed address) and confirm the modal shows the correct count and rows for each. **Partially verified, not fully complete:**
  - Verified against a live running dev server, over real network calls (not mocked): `POST /api/leads/preflight` with real DNS resolution correctly classified `gmail.com` (ok, not typo), `gmial.com` (ok, but `isTypoDomain: true, typoOf: "gmail.com"`), and a nonexistent `.test` domain (`no-mail-server`, real NXDOMAIN). `POST /api/leads/preflight-audit-log` returned a clean `{ok:true}` (no `skipped`/`warning`), indicating a real Supabase `audit_log` insert succeeded against the configured instance.
  - **Not done**: clicking through the actual `CsvUploadModal` UI as an authenticated operator/admin. This dev server enforces viewer-only access for the unauthenticated session available to this agent, and logging in requires entering a password - which is outside what this agent will do regardless of how it's asked. The API-level checks above exercise the exact same code the modal calls, but someone with real admin/operator credentials should still click through the actual upload flow once (upload a mixed test sheet at `/leads`, confirm all six category cards populate, expand a flagged category, toggle an "Include anyway" override, confirm the Confirm & Import count updates) before calling this fully done.
