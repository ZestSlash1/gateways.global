# Dispatch operator console · RFC 01

## Decisions

Keep one Next application and one service-owned Postgres ledger. The historical public schema dump is a reference, never a production migration. Apply additive migrations in order. Browser reads go through same-origin session forwarding with database role and column restrictions. Service-only operations include cache, history matching, job state and suppression. Keep auth.ts intact. Mobile contracts remain additive.

Require explicit cardinality at every query. Singletons, exact counts and intentionally bounded recent windows declare that choice. Complete collections use a stable ordered page helper. Membership filters budget encoded URL size. Body RPCs accept 1,000 keys at most and emit at most one row per key. Stop on an error instead of presenting a partial total.

Resolve syntax and domain hygiene, historical exclusions, fresh verdicts and external checks separately. Existing leads are not evidence of deliverability. Suppression and prior replies take precedence. Reuse confirmed results, exclude transient DNS failures and queue only eligible gaps. SMTP retains a shared pace and provider-wide deferral. No rotation on refusal, alternate identities or proxying. Paid verification is explicit, disabled without a key. Reserve a unique active list before provider submission. Do not retry a billable submission after an ambiguous transport error.

The Windows checker keeps an immutable input and an append-only event stream with replay of legacy JSON and torn-tail recovery. Pause, resume and cancel persist before acknowledgement. Job summaries contain counts and timing only. A scheduled reconciler imports finished results even if the browser disappears. A missing response stays unverified. Save results before publishing completion. Store immutable job counts separately from the current per-email cache.

Keep systemd scheduling independent of Next availability. One runner per job, one lock per execution and one durable UTC slot. Retry only known connection failures, record uncertain outcomes and surface stale or failed tasks. Record health locally through application outages. No test sends on deployment.

## Screens

```
Overview       Health / issues → active campaigns → verifier queue → worker status
Verification   Queue [progress, counts, rate, ETA, backoff, actions]
               Provider → file or paste → hygiene → verdicts → filter / export
Campaigns      Status and totals → audience → content → domain gates → review
Leads          Quality / history → contacts → suppression and replies
Operations     Domains / fleet → readiness and warmup → timers → audit
```

Use solid ink and teal surfaces, Geist with tabular numerals, compact headings, focus rings and plain-language status labels. Loading, no data, unavailable, stale and blocked are separate states. Never infer a clean-list grade from pending work.

## Cutover

Restore the backup to a disposable test database, apply migrations twice, verify scoped roles and the 20,901-row set, build from locked dependencies and check protected and public routes on a loopback port. Back up again, recheck drift and active sends, atomically exchange application trees and restart the unit. Keep the prior tree for rollback. Restore scoped grants if rolling back to the old anonymous browser client. Leave additive data intact.
