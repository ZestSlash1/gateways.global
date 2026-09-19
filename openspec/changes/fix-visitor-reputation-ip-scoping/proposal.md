# Proposal

## Why

The visitor-facing reputation card is supposed to show reputation scoped to only the mailbox(es) sending the visitor's active campaign — visitors on `/visitor` should never see infrastructure health beyond what's relevant to them. `getVisitorReputationSummary()` in `src/lib/server/reputation-service.ts` correctly scopes `bounceRatePercent` and `score` to the campaign's own mailboxes, but its `ipListed`/`hasActiveBlacklist` fields are computed from every sending IP in the fleet (`adminOverview.ips.some(i => i.listed)`), not just the IP(s) those specific mailboxes send through. A visitor can be shown "Listed" status — and the resulting amber/rose "Needs Attention"/"Listed" banner on their reputation card — triggered by an unrelated IP outside their own campaign's mailboxes. This is an accuracy bug, not a data-exposure one (no IP address or label leaks either way), but it directly undermines the reason the visitor page exists: giving an outside viewer an honest, scoped read of their own send health.

## What Changes

- `getVisitorReputationSummary()` computes `ipListed`/`hasActiveBlacklist` only from the `sending_ip_id`(s) actually used by `relevantMailboxes` (the campaign-scoped mailbox set), not from `adminOverview.ips` (the full fleet).
- When a campaign's mailboxes can't be resolved to specific sending IPs (e.g. no `sending_ip_id` set, or Supabase unavailable and the fallback fleet is used), fall back to the current fleet-wide behavior — over-including a listing signal in a genuine unknown case is safer than silently reporting false-clean — but this fallback path must be visible in the returned type so the UI (or a future caller) can distinguish "definitively scoped" from "fleet-wide fallback" if needed.
- No change to the admin-facing `getAdminReputationOverview()` — it already correctly shows full-fleet data by design.

## Capabilities

### New Capabilities
- `reputation/visitor-scoping`: The visitor reputation summary's blacklist/listing status must be scoped to only the sending IP(s) actually used by the mailboxes sending the visitor's own active campaign(s), matching the scoping already applied to bounce rate and score.

### Modified Capabilities
(none — no existing capability spec covers this yet)

## Impact

- `src/lib/server/reputation-service.ts`: `getVisitorReputationSummary()` logic change; may need a small helper to map `relevantMailboxes` → their distinct `sending_ip_id`s and filter `adminOverview.ips` (or fetch reputation for just those IPs) instead of using the full-fleet `.some()`.
- `src/lib/server/reputation-service.test.ts`: needs a new case — multiple sending IPs in the fleet, only one listed, and that listed IP is *not* one of the campaign's mailboxes' IPs — asserting the visitor summary reports `ipListed: false`.
- No API contract or UI component changes expected (`VisitorReputationData`/`VisitorReputationCard` shapes are unchanged) — this is a data-correctness fix inside the service, not a schema change.
