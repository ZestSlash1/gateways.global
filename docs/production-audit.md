# Dispatch production audit · 20 December 2026

Use `G:/gateways.global/conduit-live`. Baseline f7df067 matches all 320 files in src, public, supabase and the root build configuration by SHA-256. The two deployed hotfixes and two locally modified checker files are preserved. Other copies retain their work. conduit-dashboard is a junction to conduit-dashboard-new. The nested opendots project is separate.

| Working copy | Different | Missing | Extra | CRLF only |
|---|---:|---:|---:|---:|
| conduit-dashboard | 10 | 9 | 1 | 0 |
| conduit-dashboard-new | 10 | 9 | 1 | 0 |
| conduit-dashboard-OLD | 161 | 121 | 0 | 0 |
| conduit-deliverability | 88 | 113 | 2 | 0 |
| conduit-inbox-readiness-p0 | 74 | 12 | 57 | 95 |
| conduit-live | 2 | 0 | 0 | 0 |
| conduit-merge-trial | 37 | 61 | 4 | 40 |
| conduit-p0-backoff-release | 73 | 12 | 51 | 96 |
| conduit-sending-controls | 42 | 61 | 16 | 70 |
| mail.gateways.global-deployed/conduit-dashboard | 71 | 28 | 0 | 0 |

The comparison is against the running tree before reconciliation. Full filename inventories and the parity manifest are under ../ops/*20261220*. On zebi-sg-01 (ARM64), Traefik routes mail and tracking links to 3100, DB to 8030, MX to 8085. The dashboard is enabled, all five source timers active. sb-conduit-db is PostgreSQL 17.6 and sb-conduit-rest caps pages at 1000. The public schema snapshot contains 26 tables and one RPC. The only deployed migration covered mailbox verification. See [query inventory](query-audit.md).

Windows checker 2c099735-e132-419b-8333-feaa70efd5f6 completed at 2026-12-19 23:26:17.829 UTC. Dashboard job 0865e3b3-9fc8-4ab7-968f-a29d03a9d049 still read 11,726 while the cache was empty. After a public-schema data backup, the provider results were compared to the job in both directions, restored in one transaction and joined back on address, time, status and verdict. The final independent join counted 20,901 distinct, no missing and no dns_error. 20,314 deliverable, 323 risky, 264 undeliverable. No new probes. The preceding job covered the same audience and must not be used to backfill newer verdicts.
