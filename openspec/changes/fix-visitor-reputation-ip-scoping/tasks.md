# Tasks

## 1. Scope IP-listed status to the campaign's own mailboxes

- [ ] 1.1 In `src/lib/server/reputation-service.ts`, derive the distinct `sending_ip_id`(s) used by `relevantMailboxes` (the campaign-scoped mailbox list already computed in `getVisitorReputationSummary`) and filter `adminOverview.ips` down to only those IDs before computing `ipListed`, instead of `adminOverview.ips.some(i => i.listed)` over the full fleet. Verify by reading the updated function and confirming it no longer references `adminOverview.ips` unscoped for this field.
- [ ] 1.2 Handle the case where a relevant mailbox has no `sending_ip_id` (or lookup fails) by falling back to fleet-wide `ipListed` for that call, matching spec `Unresolvable sending IP falls back to fleet-wide status, never false-clean`. Verify with a unit test covering a mailbox with `sending_ip_id: null`.

## 2. Tests

- [ ] 2.1 Add a case to `src/lib/server/reputation-service.test.ts`: fleet has 2 sending IPs, only the one NOT used by the campaign's mailboxes is listed — assert `getVisitorReputationSummary` returns `ipListed: false`, `hasActiveBlacklist: false`. Verify: `npx tsx --test src/lib/server/reputation-service.test.ts` passes.
- [ ] 2.2 Add a case: the campaign's own mailbox's sending IP is listed — assert `ipListed: true`. Verify: same test file passes.
- [ ] 2.3 Add a case: campaign mailbox has no `sending_ip_id` and the fleet has a listed IP elsewhere — assert the fallback reports `ipListed: true` (not silently `false`). Verify: same test file passes.
- [ ] 2.4 Run the full existing suite (`npx tsx --test $(list of *.test.ts)`) and confirm no regressions beyond the two pre-existing unrelated failures already documented (dashboard-telemetry, first-run-checklist).

## 3. Verify in context

- [ ] 3.1 Confirm `VisitorReputationCard.tsx` and `VisitorCampaignTelemetry`/`VisitorReputationSummary` type shapes are unchanged — this is a pure logic fix, no prop or API contract change. Verify by running `npm run build` and confirming a clean TypeScript pass.
