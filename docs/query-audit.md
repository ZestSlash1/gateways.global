# Dispatch query audit

Scope covers production source at f7df067 on 20 December 2026, the public schema from PostgreSQL 17.6 and PostgREST max rows 1,000. The TypeScript parser counted 176 selects, 25 IN filters and one RPC in application code. Test fixtures and comments are excluded. Line numbers point to the baseline under src and omit .ts. A trailing i indicates an IN filter and r an RPC.

## Schema defects

| Module | Incompatibility | Repair |
| --- | --- | --- |
| sending-domains | Missing onboarding child and FK | Store status, attempts, evidence and errors under a domain and step key. Missing rows are pending. |
| dmarc-reports | begin_at, end_at, total_messages, policy and records absent. No conflict key. | Use date_begin, date_end, total_count and raw_summary. Index domain, org_name and report_id. |
| deliverability-review | Reads folder and status. Folds all domains into one. | Use landed_in and sending_mailbox, filter to the domain. |
| mailbox management, supabase, fleet-service | Missing archived_at and updated_at, resting violates the status check | Add fields and use paused, the status honored by sending gates. |
| reply-scanner, complaint-tracker | Missing replied_at and complaint_count, complained violates the queue status check | Add timestamps and counter. Preserve the original transport outcome. |
| agent-bridge, fleet-reply-alerts | Missing thread_id and rationale | Add fields. |
| fleet routes, fleet-distribution, fleet-mission-service, audit-missions, lead-allocation | No fleet_missions to fleet_agents FK, missing mission content, campaign_id and metrics. Assignment inserts omit mandatory lead_email. No queue_order, lead_id or leads FK. | Reference dot_id, add mission fields, store and query lead_email with queue position. |
| telegram-bot | Missing mailboxes.label, inserts omit mandatory audit actor | Use mailbox local part and supply actor. |
| mobile/device-store | No unique push_token upsert target | Match token uniqueness to registration ownership. |
| domain settings | Optional throttling payload has no matching column | Add nullable JSON for existing upserts. |
| Postmaster | Invented SPF, DKIM and DMARC success values when the table was empty or unavailable. Insert errors were ignored. | Return no observation on missing data, surface read and write errors, and reserve memory storage for offline use. |

## Release implementation

- Apply `20261220_dispatch_schema.sql` before browser grants. Its unique indexes require no duplicated mobile token or DMARC identity. A mission must reference an existing agent, and an agent with mission history cannot be deleted. No legacy records are deleted or assigned fabricated delivery metrics. The restored pure n8n library and tests match the local inbox-readiness source. No workflow was activated. Domain alignment uses per-source records and skips legacy summaries that have only totals.
- `src/lib/postgrest.ts` owns paged collection reads. Each query preserves its business ordering and adds the table's unique key. Exact counts detect short pages and changes to dataset size. Reads stop on count drift, a missing count or an early empty page. Separate requests cannot provide a transaction snapshot or detect every equal-size substitution. Reassignment checks that each updated queue row remains pending for that campaign. Assignment of leads to a mission still scans ordered 1,000-row candidate pages until the quota is met.
- `inChunks` budgets encoded filter bytes and deduplicates keys. `rowsIn` also pages the results of each batch. Use `chunks` for POST bodies whose results have at most one row per key. An oversized audit action filter is rejected to preserve one globally ordered window. Database updates such as queue insert and Telegram pause use exact counts instead of the size of the returned representation. Multi-request writes can commit earlier batches before a later failure.
- At review the release had 172 selects, 28 IN filters and three RPCs. Verification history and cache lookups accept up to 1,000 keys per call and return at most one row per key. Results are saved in batches of 1,000. Open jobs are paged, with a separate latest 12 terminal jobs. Automation reads use a fixed set of job identifiers and one latest suppression entry. The obsolete direct automation collection read was removed.
- Browser operations travel through the same-origin data route under the signed-in user's role. Direct writes in the wizard and stores require campaign, mailbox and audit inserts plus lead inserts, updates and deletes. The mailbox write explicitly returns permitted columns. The browser does not receive SMTP credentials. Server-only workflows still need service role credentials.
- Local tests use the installed Supabase client and a synthetic transport for 20,901 rows, a lower server ceiling, exact multiples, unstable counts, missing pages, failures after a successful page, duplicate filter keys and many-to-one suppression matches. These tests do not exercise the live gateway.

## Coverage and limits

**Page** includes unbounded reads, date and state ranges, fixed first-page reads, and joins that may return many matches per value. **Correct** includes capped mutation representations, unstable paging on nonunique keys, and variable requested windows. **Chunk** covers URL growth independently of result size. **Bounded** covers singleton, exact count, unique update, fixed UI windows and filters, already paged leads, and RPC limited to 1,000 unique keys. The blast worker consumes an intentional batch. The recipients endpoint has an explicit 500-row maximum with a separate total. Both now have an id tiebreaker. Inventory covers calls in the original release, including automation and verification modules.

| Source | Page | Correct | Chunk | Bounded |
| --- | --- | --- | --- | --- |
| `lib/ramp-guard` | 40, 41 |  |  |  |
| `lib/readiness-check` | 267 |  |  | 479, 480 |
| `lib/supabase` | 31, 74, 114, 220, 766, 805, 1042, 1137 | 357, 716, 952, 979 | 188i, 198i, 680i, 806i, 984i | 159, 314, 395, 456, 502, 583, 595, 636, 843, 886, 921, 1018, 1078 |
| `lib/warmup-guard` | 288, 480, 776, 805, 1004 |  |  | 274, 324, 606, 677, 778i |
| `lib/server/agent-bridge` | 348 |  |  | 161, 184, 209, 253, 270, 320, 343, 352, 357 |
| `lib/server/automation-runs` | 71 |  |  | 93, 114, 135, 136i |
| `lib/server/blast-worker` | 591 | 737 | 766i | 175, 179, 187, 210, 329, 336, 613, 718, 806, 817i, 818i, 861, 862i, 874 |
| `lib/server/bounce-scanner` | 65 |  |  | 248, 261 |
| `lib/server/complaint-tracker` |  |  |  | 153, 169, 208 |
| `lib/server/deliverability-review` | 125 |  |  |  |
| `lib/server/dmarc-reports` | 235 |  |  |  |
| `lib/server/domain-ramp-job` | 40, 53, 75, 76, 157 |  | 95i | 55i, 157i, 177 |
| `lib/server/fleet-distribution` | 73, 76, 77, 320 |  | 73i, 321i | 447 |
| `lib/server/fleet-mission-service` | 277 |  | 278i | 141, 143i, 173 |
| `lib/server/fleet-reply-alerts` |  |  |  | 70 |
| `lib/server/fleet-service` | 228, 238, 282, 291 |  |  | 402, 409, 482 |
| `lib/server/inbox-placement-scanner` | 143, 193, 259, 353, 419 |  |  |  |
| `lib/server/lead-allocation` | 69 |  | 70i |  |
| `lib/server/mailbox-verification-store` |  |  |  | 122r, 142, 164, 171 |
| `lib/server/mailer` |  |  |  | 35 |
| `lib/server/postmaster-service` |  |  |  | 93 |
| `lib/server/reply-scanner` | 104 |  | 106i | 37, 42, 54, 68 |
| `lib/server/reputation-service` | 131, 292, 293, 377 |  |  | 145, 197, 322 |
| `lib/server/sending-domains` | 503, 504, 582 |  |  | 527, 529i, 533 |
| `lib/server/telegram-bot` | 93, 160 | 119, 133 |  | 87, 101, 287 |
| `lib/server/unsubscribe-link` | 33 |  |  |  |
| `app/api/fleet/route` |  |  |  | 124 |
| `app/api/seeds/route` | 80 |  |  | 158 |
| `app/api/campaigns/blast/route` | 245 |  | 245i | 146, 183, 192 |
| `app/api/campaigns/send-test/route` |  |  |  | 44 |
| `app/api/campaigns/spam-check/route` |  |  |  | 31 |
| `app/api/cron/audit-missions/route` | 26, 49 |  |  |  |
| `app/api/cron/bounce-guard/route` | 244 |  |  |  |
| `app/api/cron/inbox-placement-scan/route` | 105, 137, 140 |  |  | 64, 106, 112, 123, 137i |
| `app/api/domains/approve/route` |  |  |  | 35 |
| `app/api/fleet/missions/route` | 26 |  |  | 90 |
| `app/api/fleet/replies/route` | 53, 57 |  |  | 42, 71, 148 |
| `app/api/fleet/[id]/route` |  |  |  | 46, 47 |
| `app/api/link-hosts/allowed/route` |  |  |  | 22 |
| `app/api/mailboxes/create/route` |  |  |  | 92, 157 |
| `app/api/mailboxes/manage/route` |  | 109 | 108i | 125, 143, 170 |
| `app/api/visitor/campaigns/route` | 50 |  |  | 51i |
| `app/api/campaigns/[id]/recipients/route` |  |  |  | 34 |
| `app/api/fleet/missions/test-send/route` |  |  |  | 59, 70, 76 |
| `app/api/fleet/missions/[id]/route` | 40 |  |  | 29, 117 |
