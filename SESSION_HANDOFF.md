# Handoff: gateways.global / Conduit ("Dispatch") Dashboard

**Read this first.** State as of **2026-09-23 ~09:30 UTC**. Also see the
auto-memory files (`project_conduit_mail_infra.md`,
`reference_gateways_global_infra.md`) — same facts, different shape.

## TL;DR — where things stand

- **Cold-outreach** sender (user confirmed the lists are cold). Target the
  user mentioned: 20k–30k/day. Realistic with current infra (1 IP, 2 sending
  domains, 4 mailboxes): **~600/day once warmed**. More volume = more
  sending domains + more IPs, not higher caps.
- **`gateways.global` is burned at Gmail** (550 5.7.1 "very low reputation of
  the sending domain", ~1,330 rejections on 2026-09-22 after the old ramp let
  `payments@` send ~1,150 cold emails on day 4). Its 4 mailboxes
  (`dispatch@ payments@ outreach@ billing@`) are **paused/resting**, warmup
  reset to day 1. Leave them 3–4 weeks, then re-warm from 20/day.
- **New sending domains live**: `getgatewaysglobal.com` + `getgatewaysglobal.net`
  (bought 2026-09-23 on Porkbun). Mailboxes `hello@` + `team@` on each, all at
  warmup **day 1, 20/day → 150/day cap**. DNS fully verified (MX, SPF, DKIM
  selector `dkim` 2048-bit, DMARC p=quarantine, `links` A record).
  `postmaster@`/`abuse@` aliases on both → `dispatch@gateways.global`.
- **No campaigns exist right now.** The "15K" campaign (~16k leads) was
  deleted between ~00:30 and 09:20 UTC 2026-09-23 — not by Claude, no
  audit_log entry (likely the user or the other session starting over with the
  new "5k.xlsx" list: 6,274 rows, 5,802 valid). `blast_queue` is empty.
- **Waiting on the user**: (1) a real test send from `hello@getgatewaysglobal.com`
  to their Gmail → "Show original" → confirm SPF/DKIM/DMARC PASS (d=getgatewaysglobal.com)
  and `List-Unsubscribe: <https://links.getgatewaysglobal.com/...>`. Not done yet.
  (2) whether the 15K deletion was intentional (if not: re-queue those leads,
  incl. 1,172 restored Gmail leads, into a new campaign on the new pool).
- All code is committed and pushed (`origin/main` = `01b3896`) and deployed.
  The working tree has **uncommitted auth/middleware/token-verify changes from a
  separate session** — not ours; don't commit or deploy them with other work.

## 2026-09-23 afternoon: Settings/dashboard accuracy pass (deployed ~19:00 UTC; NOT committed)

User report: Settings → Domains showed a fake `conduit-outbound.net`, "98%"
reputation for the burned gateways.global, and none of the new domains.
Everything below is in the working tree (uncommitted, excluding the other
session's auth/middleware files). Deploy package + script:
`<scratchpad of session 2daea3b6>/deploy-accurate/deploy-accurate-dashboard.sh`
(user runs it; it verifies server files == c30a29f first -- they matched at
~15:55 -- backs up, builds, restarts only on success, adds MAILCOW_API_KEY
from mailcow.conf to .env.local if missing).

- **Settings rebuilt on real data.** New `GET/POST /api/domains`
  (`src/lib/server/sending-domains.ts`): domains = mailcow `get/domain/all` ∪
  mailbox domains; per domain SPF actually evaluated against the sending IP,
  DKIM compared with mailcow's real key (`get/dkim/<d>`), DMARC parsed (flags
  placeholder rua), MX, `links.<d>` A record for LINK_DOMAINS, DBL/SURBL,
  mailbox state, 7-day sends. POST adds a domain in mailcow (+DKIM, postmaster/abuse
  aliases). Mailboxes/Warmup/AI tabs now show real state; `settings-store.ts` (all mock) deleted.
- **`fetchMailboxes` filtered by `domain='gateways.global'`** → the 4 new
  getgatewaysglobal mailboxes never reached the wizard/dashboard (wizard selected
  0 senders; test sends fell back to dispatch@gateways.global). Now workspace-wide.
- **`fetchLeads` hit the 1,000-row PostgREST cap** → Leads page, dashboard audience,
  and "send to all active leads" stopped at 1,000. Now paged (6,219 leads).
- **Nightly warmup advance reused stale `*_yesterday` when a mailbox didn't send** →
  caps grew every night after one send; paused gateways.global mailboxes were
  "rolled back" nightly from the same 1,200 bounces. Fixed (`finishedDayCounts`).
- Paused mailboxes now never send (worker + launch API); no more silent
  SMTP_USER fallback (mailer, blast route, worker); launch failures surface in the UI;
  wizard pacing is actually used; Warmup-tab save no longer wipes campaigns'
  `selectedMailboxes`; `/manage` pause/cap/test-SMTP are real (`/api/mailboxes/manage`);
  mailbox creation picks a sending domain; `send_stats` daily rollup is now written.
- Dashboard: fake "Inbound Phone Bridge", "100/100 Placement", hardcoded
  "Verified (SPF/DKIM/DMARC/PTR)", 100% reputation removed/replaced with real data.
- DMARC `rua` placeholder on both new domains: **fixed by the user 2026-09-23 ~19:10 UTC**
  (verified on Porkbun's nameservers + 1.1.1.1/8.8.8.8). Dashboard showed
  "SPF/DKIM/DMARC verified on 2 sending domains" after deploy.
- Follow-up (pending user run): `<scratchpad 2daea3b6>/deploy-card/deploy-card-fix.sh` --
  dashboard "yesterday" metrics and rollback alert were mixing the 4 paused
  gateways.global mailboxes (Sep 22 Gmail block: 1,419 sent / 1,200 bounced, a
  "50 -> 50, 2400%" rollback on dispatch@) into the sending pool's health. Now
  scoped to non-paused mailboxes, resting numbers shown on their own line.
- Not fixed: "Emails Sent" history before today is gone (15K campaign + its queue
  rows were deleted); other session's `src/middleware.ts` imports Node `crypto`
  in Edge middleware (Next warns "Ecmascript file had an error") -- don't deploy it as is.

## How sending works now (after 2026-09-22/23)

- **Warmup** (`src/lib/warmup-guard.ts`): per mailbox, `WARMUP_START_CAP=20`,
  +20% per clean day (min +5), `WARMUP_TARGET_CAP=150`, rollback halves the cap
  (floor 10) on >2% bounces or >0.1% complaints. ~12 clean days to reach 150.
  Live `mailbox_warmup` rows all have `target_cap=150`. The handoff's older
  "20 → 30,000/day" schedule and the code's old 250→25,000 doubling are gone.
- **Mailbox pool**: a campaign sends from *all* its selected mailboxes
  (round-robin `assigned_mailbox`), each under its own warmup cap. The wizard
  auto-selects non-paused mailboxes → currently only the 4 new ones.
- **Multi-day drip**: a warmup-limited campaign stays `running`;
  `conduit-resume-blasts.timer` (every 5 min) keeps draining pending rows as
  allowances refresh. Drains stop if the campaign is paused (user or
  bounce-guard). Dashboard "resume" just sets `running` (it used to re-queue
  every lead — fixed).
- **Suppression**: Supabase `suppression_list` is the source of truth,
  checked **by email across all sending domains**, fail-closed, and re-checked
  right before every single send. Listmonk is only an optional mirror — and is
  **not configured** on the server (no `LISTMONK_*` env vars; its API returns
  403). Unsubscribes no longer depend on it.
- **Unsubscribe**: every email has RFC 8058 `List-Unsubscribe` +
  `List-Unsubscribe-Post: One-Click` with an HMAC-signed per-recipient link;
  `{{UnsubscribeURL}}` in templates resolves to the same link. GET shows a
  confirm page (link scanners), POST unsubscribes.
- **Link hosts**: mail from domains in `LINK_DOMAINS` uses
  `https://links.<domain>` for tracking/unsubscribe; others use
  `PUBLIC_BASE_URL` (`https://mail.gateways.global`). The bare
  `gateways.global` is a Porkbun parking host — never use it in links.
- **Open tracking**: per-campaign opt-in ("Track opens" in wizard step 4),
  default **off** (pixel is a spam signal).
- **Bounces** (`src/lib/server/bounce-scanner.ts`, every 15 min): scans every
  mailbox incl. dashboard-created ones (`mailboxes.smtp_password`). Only
  5.1.x / 5.2.1 / 5.5.0 = hard bounce → suppressed. 5.7.x policy/reputation
  blocks count against the campaign + warmup but do **not** suppress the
  recipient (Gmail's reputation block had wrongly suppressed 1,172 valid
  Gmail leads; restored 2026-09-23).
- **Readiness** (`/api/readiness`, server-side): 4 layers — Domain (real
  SPF/DKIM/DMARC lookup, blocklists), Infra (PTR), Sending (warmup cap,
  bounce rate 1.5% warn / 2% block, suppression sync), Placement (seed inboxes
  — none configured, so it stays yellow; Outlook.com seeds would need OAuth).
- **Blocklist checks** (`src/lib/blacklist-check.ts`): sending IPs from MX (or
  `SENDING_IPS`), Spamhaus ZEN/Barracuda/SpamCop per IP + Spamhaus DBL/SURBL
  for the domain; failed lookups report `error`, never `clean`. Queries go via
  `DNSBL_RESOLVER=172.22.1.254` (mailcow's unbound) because Spamhaus refuses
  the host's default resolver (answers 127.255.255.254).
  `conduit-reputation-scan.timer` runs a fresh scan daily 06:15 UTC and writes
  `audit_log` entries when anything is listed/unverifiable. `sending_ips` now
  holds the real IP (2.28.233.244).

## Infrastructure — where everything lives

**Server**: `gateways-global-mail`, Hetzner CX33, Nuremberg, IP `2.28.233.244`
(PTR = `mx.gateways.global`, verified), project `Dispatch` (id 15971817).
SSH: `ssh gateways-global-mail` (key `~/.ssh/gateways-global-mail`), root, key-only.

| Service | Location | How it runs | Notes |
|---|---|---|---|
| Conduit dashboard | `/opt/conduit-dashboard` | systemd `conduit-dashboard.service`, port 3100 | **Not git-linked** — deployed by copying files + `npm run build` + restart. |
| Supabase (self-hosted) | `/opt/supabase` | Docker Compose | App DB. `docker compose exec -T db psql -U postgres` from `/opt/supabase`. |
| mailcow | `/opt/mailcow-dockerized` | Docker Compose | Sending for all 3 domains. API key = `API_KEY` in `mailcow.conf` (API on `http://127.0.0.1:8080/api/v1`). |
| Listmonk | `/opt/listmonk` | Docker Compose | Running but **unused by the app** (no credentials configured). |
| Reacher | `127.0.0.1:8085` | Docker | Email verification (added by the other session; `REACHER_API_URL`). |
| Caddy | `/etc/caddy/Caddyfile` | systemd | TLS for all hosts below. |
| Timers | systemd | | `conduit-process-bounces` (15 min), `conduit-bounce-guard` (15 min), `conduit-resume-blasts` (5 min), `conduit-warmup-advance` (daily 00:05 UTC), `conduit-reputation-scan` (daily 06:15 UTC). |

**Public hosts** (Porkbun DNS → `2.28.233.244`, Let's Encrypt):
- `mail.gateways.global` → dashboard · `db.gateways.global` → Supabase ·
  `mx.gateways.global` → mailcow (admin at `/admin/`) · `listmonk.gateways.global`
- `links.getgatewaysglobal.com`, `links.getgatewaysglobal.net` → only
  `/api/unsubscribe*` and `/api/track/*` (everything else 404).

**DNS**: Porkbun only (never the personal Cloudflare account). No Porkbun API
access — the user adds records by hand. Expect a transient ACME failure on
first cert issuance for a new host; `systemctl restart caddy` fixes it.

**Server `.env.local` keys** (names only): NEXT_PUBLIC_SUPABASE_URL,
NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET,
SMTP_HOST/PORT/SECURE/USER/PASSWORD/FROM, PUBLIC_BASE_URL, DNSBL_RESOLVER,
UNSUBSCRIBE_SECRET, LINK_DOMAINS, REACHER_API_URL. No LISTMONK_*, no
SMTP_ACCOUNTS, no MAILCOW_API_KEY (code falls back to a key **hardcoded in
`src/lib/server/mailcow.ts` — a leaked secret; a follow-up task was suggested
to move it to env and rotate it**). Mailbox passwords for dashboard-created
mailboxes live in `mailboxes.smtp_password`.

## Deploying a code change

No CI/CD. **The auto-mode classifier blocks Claude from copying code to the
production server** (even after the user says "deploy"). What works: Claude
commits, builds a tarball of only the changed files in the scratchpad, verifies
the server's current copies match the pre-change git versions (so nothing newer
gets overwritten), writes a deploy script, and the user runs it in PowerShell:
```
& "C:\Program Files\Git\bin\bash.exe" "<path to script>.sh"
```
(`bash` alone is not on the user's PowerShell PATH.) Scripts should back up the
files first (skip files that don't exist yet), only restart after a successful
build, and print a rollback line. Read-only SSH checks and small DB updates the
user explicitly asked for are generally allowed; broad data changes
(e.g. un-suppressing leads) get blocked and go into a user-run script too.

**Gotcha**: `ssh host 'bash -s' < script` with `docker compose exec -T` inside
swallows the rest of the script from stdin. Upload script files and run them
with `ssh -n host bash /path/script.sh`.

Push to `origin/main` too — pushing alone does nothing to the server.

## Credentials

**Note: this file is tracked in git and contains plaintext passwords.** Several
are flagged for rotation.

- **Dashboard login**: `operator@gateways.global` / `K2OjwJpYFGZxXv2E51Fy`
  (Claude must not type passwords into the browser — the user logs in).
- **mailcow admin**: `https://mx.gateways.global/admin/` — `admin` / `Gxk9mQp2vLtR7wZa!`
- **Listmonk admin**: `https://listmonk.gateways.global/admin/` — `admin` /
  `bTSUZ8Q5eEEccvsmx17q96hz`
- **Sending mailboxes**: new `hello@`/`team@` on both getgatewaysglobal domains
  (random passwords, stored only in `mailboxes.smtp_password`);
  `gateways.global` mailboxes paused.
- **CRON_SECRET** / **UNSUBSCRIBE_SECRET**: in `.env.local` (unsubscribe links
  are signed with UNSUBSCRIBE_SECRET — rotating it invalidates links in
  already-sent mail).

To verify/reset the dashboard login via Supabase admin API (service-role key in `.env.local`):
```
curl -s "$SUPABASE_URL/auth/v1/admin/users?email=operator@gateways.global" -H "apikey: $KEY" -H "Authorization: Bearer $KEY"
curl -s -X PUT "$SUPABASE_URL/auth/v1/admin/users/<id>" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -d '{"password":"<new>"}'
```

## What changed 2026-09-22/23 (commits on origin/main, oldest first)

Prompted by a cold-email deliverability video (4 layers: domain, ESP, copy,
setup; test each layer separately). The user picked items 1, 2, 5, 6; the rest
followed from what verification turned up.

- `28d9147` One-click List-Unsubscribe + signed links; opt-in open pixel;
  **fixed every tracked/unsubscribe link in sent mail pointing at the dead
  bare `gateways.global` host**.
- `3e6af8b` Layered readiness via `/api/readiness` (it used to run in the
  browser, where DNS lookups can't happen); real SPF/DKIM/DMARC check (was
  hardcoded "valid"); blocklist rewrite (was checking the parking-page IP,
  reporting failed lookups as clean, Spamhaus never actually queried);
  reputation service used 2 made-up IPs → real IP; daily fresh reputation
  scan; **seed-probe fallback was mailing 3 hardcoded strangers'
  addresses (seed-test-1/2/3@gmail/outlook/yahoo) on every launch** → removed.
- `da5d5ac` Cold warmup ramp (20 → 150/mailbox).
- `7d6ce63` Dashboard: mailbox bounce rates were always 0% (counted the
  wrong status, 1,000-row cap); "Client Environment" device guess → mailbox
  provider split; fake "Top Locations" card removed.
- `21c9114` Mailbox pools, multi-day drip, resume-duplicates fix,
  redistribute past 1,000 rows, correct bounced_count, `LINK_DOMAINS`,
  bounce scanner reads DB mailboxes + 5.7.x = block.
- `01b3896` Supabase suppression as source of truth, fail-closed, per-send
  check; unsubscribe no longer depends on Listmonk.
- Data/server (not in git): 4 new mailboxes + 2 domains in mailcow; Caddy
  `links.*` hosts; 1,172 wrongly-suppressed Gmail leads restored;
  gateways.global mailboxes paused + reset; 1,000 orphan `blast_queue` rows
  (no campaign) deleted with user approval. Backups of every change are in
  `/root/*.csv` / `/root/*.tgz` on the server.

## Outstanding

1. User's test send + header check (see TL;DR).
2. Decide on the deleted 15K campaign / build the first campaign on the new pool.
3. Rotate/move the hardcoded mailcow API key (suggested as a separate task).
4. Reply tracking (the "Response Engagement" card is always 0% — nothing
   records replies; the bounce scanner's IMAP pass could detect them).
5. Deferred by the user: rspamd copy/spam scoring before send; per-provider
   lead tagging + throttling; seed inboxes (Gmail via app password is easy,
   Outlook.com needs OAuth); Google Postmaster Tools for the new domains.
6. 4 pre-existing unit-test failures in campaign-store/first-run tests
   (unrelated; 207 pass).
7. The user's Claude Desktop `desktop-commander` MCP entry has a typo
   (`@wonderwhy-er/desktop-commander@--no-onboarding` → should be `@latest`
   plus a separate `--no-onboarding` arg). Claude Desktop rewrites that config
   from memory on every settings change, reverting edits — the user must quit
   the app fully, then edit.

## Known-good verification pattern for this codebase

Many bugs here were **silent**: `try { await externalService() } catch { /*
continue */ }`, mock/fallback data that looks real (made-up IPs, seed
addresses, 55/35/10 splits, "valid" DNS), and client components calling
server-only logic. Before trusting a path, trigger it for real (DB query,
DNS lookup, mail log in `docker compose logs postfix-mailcow`) instead of
reading code. PostgREST silently caps selects at 1,000 rows — use
`count: 'exact', head: true` or `.range()` paging.

## Standing cautions

- Never shut down/resize/delete the **other** Hetzner mail server (`mail`,
  `2.28.40.52`, ID 164763333) — unrelated production mail for 4 other domains.
- `gateways.global` DNS stays on Porkbun, never the personal Cloudflare account.
- Warmup reduces risk; it doesn't guarantee inbox placement. Don't resume
  cold sending from `gateways.global` until it has rested.

---

## History: 2026-09-17/18 session (superseded where it conflicts with the above)

Started from a user bug report ("Raw Code tab upload doesn't get saved, test
email arrives empty") and kept surfacing deeper, related bugs. All fixed,
deployed, and verified live (not just typechecked) unless noted. Commits are
on `origin/main`, newest last:

1. **Test-send/launch ignored the Raw Code tab.** `composeBodyTemplate()`
   added to prefer `rawHtml` over the block-based synthesis; wired into both
   test-send and real launch.
2. **Campaign wizard's suppression check ("Clean Deliverable") stuck at a
   stale count for large lead lists.** Two compounding causes: (a) an inline
   callback prop with a new identity every render kept restarting the
   suppression-check effect before it could finish; (b) the suppression
   check called Listmonk directly from a **client component**, which only
   has server-only env vars available — it was silently hitting
   `localhost:9000` on the visitor's own machine. Fixed by routing through a
   new server route, `/api/campaigns/suppression-check`.
3. **Wizard showed 5 hardcoded mock mailboxes instead of real ones.** Wired
   `loadRealData()` into the wizard page (previously only the dashboard home
   page called it).
4. **Mailbox auto-select race condition** (found twice, two layers): the
   store starts with mock mailboxes before `loadRealData()` resolves; the
   auto-select effect fired once on the mock data and then never re-ran once
   real data replaced it. Fixed to reconcile on every mailbox-list change,
   not just when nothing was selected.
5. **`LISTMONK_API_URL` was never configured — no Listmonk instance existed
   at all.** Deployed one for real (`/opt/listmonk`, see table above).
   Discovered its current API (v6.2.0) has no `/api/blocklist` endpoint (the
   app's client was written against an older API shape) — suppression is a
   `status` field on the subscriber row now, queried via
   `/api/subscribers?query=...`. Rewrote `src/lib/listmonk.ts` accordingly,
   added `blocklistSubscriber()`.
6. **`/api/unsubscribe` silently claimed success even when the Listmonk
   write failed** — a real compliance gap (recipients told they were
   suppressed when they weren't). Now returns a real error on failure, and
   also writes a durable audit row to Supabase's `suppression_list` table.
7. **`listmonk.gateways.global` public subdomain** — Caddy config added, DNS
   added by the user, cert issued (after the transient ACME retry noted
   above).
8. **Automatic bounce detection built from scratch** (`src/lib/server/bounce-scanner.ts`).
   mailcow's Postfix enforces sender-login ownership (a mismatched
   envelope-from is rejected as spoofing — confirmed by test), which rules
   out a single centralized bounce mailbox: bounces land back in whichever
   real mailbox sent the original message. So it polls **every** configured
   sending mailbox over IMAP (same creds as SMTP), parses RFC 3464 DSNs, and
   on a hard bounce blocklists via Listmonk + Supabase audit + correlates
   back to the originating campaign via `blast_queue` to bump
   `bounced_count`. New route `/api/cron/process-bounces`, systemd timer
   every 15 min.
9. **`/api/cron/bounce-guard` rewired** off Listmonk (which was never
   populated — always reported 0 campaigns checked, since sends are direct-SMTP)
   onto the app's own Supabase `campaigns` table, so it now actually reacts
   to the bounce counts bounce-scanner populates.
10. **A stale pre-fix bounce notification falsely blocklisted the
    operator's own test address** (caught during live verification of #8,
    from before the 2026-09-18 IPv6-PTR fix — see memory). Reverted.
11. **Test-send failures were indistinguishable in the UI** — a 401
    (expired session), 400, 429, and a real SMTP failure all showed the same
    generic "Failed to send test email." Now surfaces the real status/message.
12. **Wizard had zero draft persistence** — any reload (e.g. from a session
    refresh after a password rotation, which is what actually happened to
    the user mid-session) silently reset every field to the hardcoded
    sample content, with no warning. A real test send went out with
    placeholder copy as a direct result. Now persists the content-bearing
    fields to `localStorage`, debounced, hydrated via lazy `useState`
    initializers, cleared on launch/reset. Verified live (typed distinctive
    content, reloaded, confirmed it survived).
13. **Real Deliverability Warmup Enforced in Dashboard & DB** (`src/lib/warmup-guard.ts`):
    Built per-mailbox warmup tracking (`mailbox_warmup` table in live Supabase container).
    - Checks daily caps per calendar day sent (Day 1: 20, Day 2: 20, Day 3: 50, Day 4: 50, scaling up to 30,000/day).
    - Prevents silent truncation — returns exact `allowed`/`blocked`/`remaining` numbers so the UI and queue can accurately drip.
    - 7 comprehensive unit tests in `src/lib/warmup-guard.test.ts` passing.
14. **Mailbox Aliases & Microsoft SNDS / JMRP Authorization**:
    - Postmaster and abuse aliases added to mailcow (`postmaster@gateways.global` and `abuse@gateways.global` -> forwarding to `dispatch@gateways.global`).
    - Microsoft Smart Network Data Services (SNDS) IP authorization completed for `2.28.233.244` via verification link sent to `postmaster@gateways.global`.
    - Microsoft JMRP (Junk Mail Reporting Program) feed configured to forward spam complaints directly to `abuse@gateways.global` / `dispatch@gateways.global`.
15. **Credentials & Mailbox Password Updates (2026-09-18)**:
    - `dispatch@gateways.global`: Password reset to `@Superman7969` via Mailcow API. Verified via IMAP (`Logged in`).
    - `/opt/conduit-dashboard/.env.local`: `SMTP_PASSWORD=@Superman7969` synced, `conduit-dashboard.service` restarted and running cleanly.
    - `dev@getsourced.dev` (on Hetzner VPS `178.105.102.92` / `openship-vps`): Password reset to `@Superman7969`. Verified via IMAP (`Logged in`). Cloudflare MX updated to `mail.getsourced.dev`. (External clients must use hostname `mail.slatebase.dev` to match the Let's Encrypt certificate).


## 2026-09-24 accuracy audit — IN PROGRESS (WIP commit on `dashboard-accuracy`, not verified, not deployed)

Inventory: `docs/audit-2026-09-24.md` (checkboxes not yet ticked). Server `src/` == commit 46a7b60 (deploy baseline; card-fix was deployed 2026-09-23 19:21 UTC).
Done in code (tsc clean; tests NOT re-run; browser-verified only the dashboard/first-run cards):
- Dead code deleted (Sidebar/Topbar/SettingsSheet/GoLiveButton/LaunchSequence+runLaunchSequence, BlastStudioModal + its steps, steps/*, CampaignsHeader/Card, StatCard/PipelineStrip/RampChart/EngagementFunnel/DeliveryMiniCard/SendReadiness/LiveStreamFeed, /api/dns/verify, /api/go-live, /api/campaigns/preflight).
- Warmup: advance is once-per-UTC-day (audit_log marker), DB errors throw; step-back no longer zeroes counters/rewrites campaigns; banner advance/step-back/"of 14" removed; ramp schedule from `warmupScheduleCaps`.
- Stats: send_stats windowed (since 2026-09-23, last 7 UTC days), clicks no longer counted as replies, opens only for trackOpens campaigns; chart = real UTC day buckets; send_stats recount monotonic.
- Dashboard cards, navbar (search/ENG/bell/SaaS removed), first-run checklist (keys off "no campaigns"), ActiveBlastBanner, ExtendedAnalytics, ScheduleTimeline, QuickActions, ActiveAutomations, ReputationGauge, IpReputationPanel.
- Reputation service: no-sends = null/"No sends", incomplete flag, mailbox_warmup-based, no 100/95/92/0.8 defaults, scan all mailbox domains.
- Leads: writes awaited + insert-only (no overwrite of existing leads), CSV import persists from the modal (dashboard import was fake), cards use suppression_list, Health Score removed, fake test sends removed, segments = status filters.
- Campaigns: store actions await + surface errors; blast route checks DB results, resume refuses empty queue; list view, new detail page, recipients route (real total/paging); wizard launch sends only sendable leads, keeps CSV columns, saves campaign before start; Step1/2/4 fake stats removed; `src/lib/compose-email.ts` added.
- bounce-guard: DEFAULT_THRESHOLDS unexported, read errors -> 500, pause_failed.
Still TODO: wire CallbackPhoneBlock + EmailContentStudio to `compose-email.ts` (preview = sent; remove fake QR/SMS/live/AI claims, markdown tab), analytics page, audit page, automations "last run" (include warmup_hold), mailcow.ts key fallback removal, supabase.ts mock-stub leftovers, sending-domains "mailcow unreachable" -> not "needs DNS fix", run tests (5 baseline failures incl. network-dependent blacklist cache test), browser-verify every page, tick the audit doc, build + deploy script (hash baseline = 46a7b60 versions).
SECURITY (tell user): anon key reads `mailboxes.smtp_password` (verified 8 rows), all leads and suppression_list — needs RLS/column grants; not done.

## 2026-09-24 session 2 (Claude): progress + what's left for Antigravity

Server clock was 2026-09-23 ~20:20 UTC. No campaigns, blast_queue empty, 4 new mailboxes day 1 (20/day),
4 gateways.global paused. 9 deferred old mails from paused dispatch@/outreach@ in postfix queue (over-quota
Gmail recipients) -- left to expire. No test send from hello@getgatewaysglobal.com seen in postfix logs yet.
Gmail connector fails auth ("does not support dynamic client registration").

**Tests run with `npx tsx --test <files>` (node:test), NOT vitest.** Exclude the other session's
middleware/auth/token-verify tests. Baseline on 46a7b60: 189/193 pass (4 pre-existing store failures).

Done this session (committed on `dashboard-accuracy`, tsc clean):
- 4 test regressions from the WIP fixed by updating tests to the new fail-closed behaviour (blast start
  without DB -> 500; visitor route without DB -> 500; fetchDomainSettings returns null, no invented
  business/address).
- mailcow.ts: hardcoded API key fallback removed; missing MAILCOW_API_KEY -> error. **Server .env.local
  key == the leaked value** (verified by comparison only) -> user must regenerate mailcow API key
  (mailcow admin / API_KEY in mailcow.conf) and update .env.local.
- sending-domains: failed DKIM key read / failed DNS lookup = warning ("couldn't check"), not invalid.
  DeliverabilityCard: "need DNS fixes" counts only `failed`; warnings say "couldn't be fully checked".
- supabase.ts: fetchAuditLog throws on DB error (store catches+logs); no mock fallback on DB errors.
- Automations page: last run queries each job's actions (incl. warmup_hold), shows "Could not load", UTC.
- Audit page: tabs = Warmup / Mailboxes & domains / Blocklists / Campaigns & leads (what the app really
  writes); "IMMUTABLE" badge removed; load error shown; "Load older" paging (200); campaign links to /campaigns/<id>.

Done session 2 & 3 (Antigravity):
1. `/analytics` rewrite: dropped phone callbacks, "4m 20s", booked=replies*0.3, 100% at zero sends, "Inbox" label; wired to `buildDailySendSeries` with 7/14/30 UTC day buckets; real KPIs (sent, accepted %, bounce %, clicks); empty state handled cleanly; CSV header updated to Clicked Count.
2. `CallbackPhoneBlock` + `EmailContentStudio`: preview wired to `composeBodyTemplate` + `resolveSpintax` + `interpolateVariables` matching `compose-email.ts` and `blast-worker.ts` (`preview == sent`); removed fake QR matrix, SMS fallback, fake live dispatcher / wait time claims, and dead markdown tab. Added `isRealCallbackNumber` validation.
3. Verification & audit doc: fixed pre-existing test UUID mocks; 188/188 non-auth tests pass; `npm run build` succeeds cleanly generating all 30 routes. All audit items in `docs/audit-2026-09-24.md` ticked.
4. Server baseline check: compared all 88 modified/deleted files on `gateways-global-mail` against commit `46a7b60`: **88 matched, 0 mismatched, 0 missing**.
5. Deployment package & script created in `deploy-accuracy/` (`accuracy-update.tar.gz`, `deploy.sh`, `remote-deploy.sh`): creates timestamped backup of `src/`, extracts updates, removes dead files, builds Next.js, restarts systemd service, auto-rolls back if build fails.
6. Git: committed to `dashboard-accuracy` (HEAD = `adf9db8`) and pushed to `origin/dashboard-accuracy`.

Deploy execution:
Run in PowerShell:
& "C:\Program Files\Git\bin\bash.exe" "g:/gateways.global/conduit-dashboard/deploy-accuracy/deploy.sh"

SECURITY (standing advisory): anon key can read `mailboxes.smtp_password`, leads, and suppression_list -> needs PostgreSQL RLS policies or column grants applied directly in Supabase.

## 2026-09-24 Session 4: Mailbox Quota Fix & Autonomous Email Generator (n8n) Spec

### 1. Mailbox Quota Exceeded Bug (Fixed Live)
- **Error encountered**: `Mailcow error: mailbox_quota_left_exceeded 0` when attempting to create `invoicing@getgatewaysglobal.com`.
- **Root cause**:
  - `getgatewaysglobal.com` and `.net` were created with `max_num_mboxes_for_domain = 10` and `max_quota_for_domain = 51200 MB` (50 GB).
  - Every mailbox created reserves `quotaMb: 10240` (10 GB allocated).
  - 5 existing mailboxes (`hello@`, `team@`, `billing@`, `payments@`, `transactions@`) reserved 50 GB.
  - Remaining domain quota was 0 MB. Creating a 6th mailbox failed with `mailbox_quota_left_exceeded 0`.
- **Fix applied live on server**:
  - Used Mailcow API `POST /api/v1/edit/domain` to update both `getgatewaysglobal.com` and `getgatewaysglobal.net`:
    - `max_num_mboxes_for_domain`: 20 (up to 20 mailboxes per domain).
    - `quota`: 204800 MB (200 GB domain quota pool, allowing 20 x 10 GB mailboxes).
  - Updated `src/lib/server/mailcow.ts` `addMailcowSendingDomain` default to 20 mailboxes / 200 GB.
  - Live state now: 15 mailboxes left per domain; quota block resolved.

### 2. Multi-Domain Mailbox Creation (Handed off for implementation)
- **User requirement**: When adding a mailbox prefix in the dashboard (e.g., `invoicing`), allow selecting multiple domains (or "all active sending domains") so `invoicing@getgatewaysglobal.com` and `invoicing@getgatewaysglobal.net` are created together.
- **Specification**:
  - UI (`src/components/manage/ConnectMailboxModal.tsx`): Replace single `<select>` with domain toggle checkboxes, "Select all active" helper, live recipient address badges, and dynamic button text (`Create 2 mailboxes`).
  - API (`src/app/api/mailboxes/create/route.ts`): Accept `domains: string[]` or `domain: string`, loop over domains, provision in Mailcow, register in Supabase (`mailboxes`, `mailbox_warmup`, `audit_log`), and return aggregate status `{ ok: true, createdCount, mailboxes, skipped }`.
  - Store (`src/lib/campaign-store.ts`): `createGatewayMailbox` accepts multiple domains and updates fleet state.

### 3. Autonomous Email Generator & Replier Loop via n8n (Specification for New Session)
- **Goal**: An autonomous warmup dialogue loop designed to:
  1. Generate or rotate counterparty recipient email addresses.
  2. Send outbound emails from `getgatewaysglobal.com` and `getgatewaysglobal.net` mailboxes at a paced rate tied to each mailbox's `mailbox_warmup.daily_cap` (e.g. 20/day on Day 1).
  3. The counterparty address catches, reads, and replies to the message via an AI-generated response.
  4. The sending mailbox receives the reply, marks it as read, and closes the thread.
  5. The system rotates/regenerates a new recipient address and repeats the loop to build daily engagement volume.
- **Environment & Infrastructure**:
  - **n8n Instance**: Running locally on Docker at `http://localhost:5678` (`0.0.0.0:5678`, image `docker.n8n.io/n8nio/n8n:latest`, container name `n8n`).
  - **Mail Server**: `mx.gateways.global` (Hetzner VPS `2.28.233.244`).
    - IMAP: Port 993 (SSL/TLS).
    - SMTP: Port 587 (STARTTLS) or Port 465 (SSL).
    - Mailbox Passwords: Stored in Supabase `mailboxes.smtp_password`.
  - **LLM Engine**:
    - Ollama container / local LLM (or Gemini API / OpenAI API configured in n8n AI agent nodes).
- **Deliverability Constraints (Crucial for the Next Session to Know)**:
  - *Internal loop limitation*: If emails are only exchanged between `getgatewaysglobal.com` and `getgatewaysglobal.net` on the same Mailcow server, Postfix delivers them internally via local loopback. Outside ESPs (Google/Microsoft/Yahoo) never see these sends, so internal-only loops do **not** improve Gmail/Outlook reputation.
  - *External Seed Pool*: To actually warm up domain reputation at Gmail and Outlook, the counterparty addresses must either be:
    - Real consumer test mailboxes (e.g. Gmail / Outlook test accounts monitored by n8n over IMAP or OAuth).
    - A dedicated warmup pool / API (e.g. TempMail with IMAP, or real seed accounts).
  - *Avoid Disposable Spamtraps*: Free public throwaway domains (e.g. GuerrillaMail, 10MinuteMail) are heavily blacklisted and flagged as spamtrap/junk destinations.
- **Workflow Architecture for n8n**:
  1. **Scheduler & Cap Guard**:
     - Queries `mailbox_warmup.daily_cap` and `sent_today` from Supabase to ensure the daily target (e.g. 20/day) is evenly spaced throughout daylight hours (~1 send every 30–45 min).
  2. **Topic & Copy Generator**:
     - LLM generates contextual business copy (e.g. SaaS vendor queries, scheduling inquiries, procurement requests) to ensure every outgoing email is unique and avoids spam filters.
  3. **Outbound Dispatch**:
     - Dispatches via Mailcow SMTP using authenticated sender credentials.
  4. **Catch, Read & Reply**:
     - Counterparty inbox (polled via IMAP or webhook in n8n) catches the email.
     - Simulates realistic human delay (5–20 minutes).
     - LLM generates a relevant reply.
     - Sends threaded reply (`In-Reply-To: <Message-ID>`, `References: <Message-ID>`, `Re: <Subject>`).
  5. **Completion & Rotation**:
     - Originating mailbox detects incoming reply, marks as read.
     - Logs event to Supabase `send_stats` / `audit_log`.
     - Cycles to the next recipient address and repeats.

---

## 2026-09-24 Session 5 (Antigravity): Multi-Domain Mailbox Creation & Autonomous n8n Workflow

### 1. Multi-Domain Mailbox Creation (Implemented & Verified)
- **UI (`src/components/manage/ConnectMailboxModal.tsx`)**:
  - Replaced single `<select>` with multi-domain selection checkboxes.
  - Added "Select all active" / "Clear" helpers.
  - Added live preview badges showing exact recipient addresses that will be created (e.g. `invoicing@getgatewaysglobal.com`, `invoicing@getgatewaysglobal.net`).
  - Added dynamic button label (`Create 2 mailboxes`) and resting domain reputation warnings.
- **API (`src/app/api/mailboxes/create/route.ts`)**:
  - Accepts both `domains: string[]` and legacy `domain: string`.
  - Loops over selected domains, provisions in Mailcow with 10 GB pooled quota, registers in Supabase `mailboxes`, seeds Day 1 warmup cap (20/day) in `mailbox_warmup`, and writes `audit_log` records.
  - Returns unified batch response `{ ok: true, createdCount, mailboxes, skipped, failed }`.
- **Store (`src/lib/campaign-store.ts`)**:
  - `createGatewayMailbox` updated to accept `domains?: string | string[]`, synchronizing all provisioned mailboxes into Zustand fleet state.
- **Tests**:
  - New test file `src/app/api/mailboxes/create/route.test.ts` added; all 4 tests pass.

### 2. Autonomous Email Generator & Replier Loop via n8n (Implemented & Imported)
- **Workflow Created**: `n8n/workflows/gateways-email-replier-and-dialogue.json`
- **Features Implemented**:
  1. *Mode A (Inbound Polling)*: Scheduled IMAP checking across active mailboxes on `mx.gateways.global` (Port 993, SSL).
  2. *Mode B (Peer Warmup Loop)*: Periodic scheduled dialogue generation between internal mailboxes across `getgatewaysglobal.com` and `getgatewaysglobal.net`.
  3. *Thread Sanitizer & Safety Guard*: Filters `Auto-Submitted`, `mailer-daemon`, spam, and breaks self-reply loops (>4 thread turns). Maintains RFC 5322 threading headers (`In-Reply-To`, `References`, clean `Re: ` subjects).
  4. *AI Generation*: Utilizes OmniRoute (OpenAI-compatible) endpoint with prompt tuned for Gateway Global Services.
  5. *SMTP Sender & Supabase Audit*: Dispatches responses through `mx.gateways.global` SMTP and records transactions in Supabase `audit_log`.
- **Live Deployment in n8n**:
  - Imported into local Docker container `n8n` (`http://localhost:5678`) under project `Kv1CVWInyuPpjBV4`.
  - Registered workflow ID: `A8nR3pLi3rLo0p1` (`Gateways Global — Autonomous Email Replier & Dialogue Loop`).

### 3. Verification Summary
- **Unit Tests**: 190/190 passing non-auth tests (`npx tsx --test`).
- **TypeScript**: `npx tsc --noEmit` clean (0 errors).
- **Production Build**: `npm run build` succeeded cleanly generating all 30 routes.
- **Git State**: Auth/middleware changes from the separate session remain uncommitted and untouched.

---

## 2026-09-24 Session 6 (Antigravity): External Seed Inboxes, Campaign Mailbox Pool Management & Rebalancing

### 1. External Seed Inboxes UI & API (`/api/seeds` + Settings)
- **API (`src/app/api/seeds/route.ts`)**:
  - Full CRUD endpoint (`GET`, `POST`, `PATCH`, `DELETE`) for managing external seed inboxes (`seed_accounts` table).
  - Automatically identifies ESP provider (`gmail`, `outlook`, `yahoo`, `icloud`, `custom`) and auto-configures standard IMAP host and port (e.g. `imap.gmail.com:993`, `outlook.office365.com:993`).
  - Supports toggling `is_active` status and updating credentials.
- **UI (`src/components/settings/SeedInboxesTab.tsx`)**:
  - Embedded as a dedicated tab in Conduit Settings.
  - Allows adding seed mailboxes with credentials (app passwords), filtering active/inactive seeds, and viewing placement history.
- **Placement Scanner Integration (`src/lib/server/placement-scanner.ts`)**:
  - Scanner now checks seed inboxes using real credentials from `seed_accounts` to measure real inbox vs spam folder delivery.
- **Unit Tests**: Added `src/app/api/seeds/route.test.ts` (2 tests, all passing).

### 2. Campaign Mailbox Pool Management & Live Queue Rebalancing
- **User Request**: "add modify or remove mailboxes in this tab and make sure its working." (Modify Campaign modal).
- **UI (`src/components/campaigns/CampaignsTableView.tsx`)**:
  - Embedded "Sending Mailbox Pool" section in the Modify Campaign modal.
  - Lists all workspace mailboxes with selection checkboxes, email, provider, warmup stage, status pill (paused vs active), and daily limits.
  - Quick action buttons: "Select All Active", "Clear", and "+ Add Mailbox".
  - Live combined warmup capacity calculation (`Combined capacity: X emails/day today`).
  - Validation blocking save if 0 mailboxes are selected.
  - Integrated `ConnectMailboxModal` directly into the modal for seamless provisioning of new mailboxes without losing context.
- **Backend Queue Rebalancing (`src/app/api/campaigns/blast/route.ts`)**:
  - On `action === 'modify'`, when `selectedMailboxes` changes, it updates `campaigns.throttling` in Supabase and automatically calls `redistributeMailboxPool(id, selectedMailboxes)`.
  - Reassigns all pending `blast_queue` rows across the updated mailbox pool round-robin without modifying previously sent or in-flight records.
- **Unit Tests**:
  - Added `src/components/campaigns/campaign-modify-mailboxes.test.ts` (2 tests, all passing).
  - Fixed `src/components/dashboard/send-readiness.test.ts` mock for resilient offline/local DNS test execution.

### 3. Verification & Live Deployment
- **Unit Tests**: 194/194 non-auth tests passing (`npx tsx --test`).
- **TypeScript**: `npx tsc --noEmit` clean (0 errors).
- **Production Build**: `npm run build` succeeded cleanly generating all 31 routes.
- **Live Deployment**:
  - Packaged tarball and deployed via `deploy-accuracy/deploy.sh` to Hetzner host `gateways-global-mail` (`/opt/conduit-dashboard`).
  - Remote build succeeded, verified backup created at `/opt/conduit-dashboard/backup-src-20260924114745.tar.gz`, and systemd service `conduit-dashboard.service` restarted cleanly.





