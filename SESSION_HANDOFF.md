# Handoff: gateways.global / Conduit Dashboard

**Read this first.** Everything below reflects state as of **2026-09-17/18**. The
previous version of this file described an earlier, now-superseded phase of
the project (slatebase.dev on falcon via n8n) — that phase is over. Also see
the auto-memory system (`project_conduit_mail_infra.md` and
`reference_gateways_global_infra.md`) for the same info in a different form —
this file is the denser, single-document version for a fresh session.

## What this project is

A Next.js campaign-sending dashboard ("Conduit"/"Dispatch") for the client
domain `gateways.global`, fully self-hosted on one dedicated VPS. No more
n8n, no more falcon/slatebase involvement — that entire earlier architecture
was replaced on 2026-09-16 with direct SMTP sending.

## Infrastructure — where everything lives

**Server**: `gateways-global-mail`, Hetzner CX33, Nuremberg, IP `2.28.233.244`,
project `Dispatch` (id 15971817). SSH: `ssh gateways-global-mail` (key at
`~/.ssh/gateways-global-mail`, aliased in `~/.ssh/config`), root, key-only.

Running on it:

| Service | Location | How it runs | Notes |
|---|---|---|---|
| Conduit dashboard | `/opt/conduit-dashboard` | systemd `conduit-dashboard.service`, port 3100 | **Not git-linked** — deployed by `scp` + `npm run build` + restart. Repo is private (`ZestSlash1/gateways.global`, branch `main`) but the *server* doesn't pull from it. |
| Supabase (self-hosted) | `/opt/supabase` | Docker Compose | App DB — campaigns, mailboxes, leads, blast_queue, suppression_list, send_stats. |
| mailcow | `/opt/mailcow-dockerized` | Docker Compose | Real mail sending (Postfix/Dovecot/Rspamd/SOGo). |
| Listmonk | `/opt/listmonk` | Docker Compose, own Postgres | Suppression/blocklist store only — **not** used for sending campaigns. Bound to `127.0.0.1:9000` only. |
| Caddy | host-level, `/etc/caddy/Caddyfile` | systemd | Reverse proxy + auto Let's Encrypt for all four subdomains below. |
| conduit-process-bounces.timer | systemd | every 15 min | Scans sending mailboxes for bounce DSNs. |
| conduit-bounce-guard.timer | systemd | every 15 min | Pauses campaigns exceeding bounce-rate threshold. |
| Reacher | localhost:8085 | Docker | Email verification engine (live SMTP mailbox & catch-all checking). |

**Public subdomains** (all Porkbun DNS → `2.28.233.244`, all with valid
Let's Encrypt certs as of 2026-09-17):
- `mail.gateways.global` → dashboard (port 3100)
- `db.gateways.global` → Supabase (port 8000)
- `mx.gateways.global` → mailcow admin/webmail (port 8080)
- `listmonk.gateways.global` → Listmonk admin UI (port 9000, localhost-bound, proxied)

**DNS**: Porkbun, NOT Cloudflare — deliberate, client-privacy requirement (don't
put this domain on the personal Cloudflare account). No Porkbun API access
from Claude Code sessions; DNS record changes need the user to add them
manually via the Porkbun dashboard. When you do, expect a **transient ACME
HTTP-01 failure** the first time Caddy tries to issue a cert (Let's Encrypt's
validators can hit Porkbun's parking-page IPs before propagation finishes
everywhere) — `systemctl restart caddy` a minute or two later resolves it.
This has happened twice now (db.gateways.global, listmonk.gateways.global).

## Deploying a code change

There is **no CI/CD**. The loop is manual:
```
scp <file> gateways-global-mail:/opt/conduit-dashboard/<same path>
ssh gateways-global-mail "cd /opt/conduit-dashboard && npm run build"
ssh gateways-global-mail "systemctl restart conduit-dashboard.service"
```
Also commit + push to `origin/main` on GitHub for history/backup — but pushing
alone does **nothing** to the live server. Both steps are required.

`.env.local` lives only on the server (`/opt/conduit-dashboard/.env.local`),
never in git. Any env value containing a space (e.g. `LISTMONK_API_TOKEN`,
which must be `token <user>:<key>` with the literal `token ` prefix) needs to
be double-quoted in that file, or a plain `source .env.local` from a shell
will misparse it (systemd's own `EnvironmentFile=` parser handles it fine
either way — only manual bash-sourcing breaks).

## Credentials (server-local, not in git)

All of these are in `/opt/conduit-dashboard/.env.local` on the server, or
listed here for quick reference. **Several are flagged for rotation** — none
of this is final-state security hygiene, just what's working right now.

- **Dashboard login**: `operator@gateways.global` / `K2OjwJpYFGZxXv2E51Fy`
  (rotated 2026-09-17 — the original password was never known to this
  session; if login still fails for the user, verify via Supabase admin API
  rather than guessing, see below).
- **mailcow admin**: `https://mx.gateways.global/admin/` (not `/` — that's
  the *mailbox-user* login and will look like it's failing) — `admin` /
  `Gxk9mQp2vLtR7wZa!`
- **Listmonk admin**: `https://listmonk.gateways.global/admin/` — `admin` /
  `bTSUZ8Q5eEEccvsmx17q96hz`
- **Listmonk API user** (for the app): username `conduit-api`, token in
  `.env.local` as `LISTMONK_API_TOKEN="token conduit-api:<key>"`
- **Sending mailboxes** (mailcow): `dispatch@gateways.global` (default
  `SMTP_USER`) and `payments@gateways.global` (in `SMTP_ACCOUNTS` JSON env
  var) — both real, both send actual mail via `mx.gateways.global`.
- **CRON_SECRET**: in `.env.local`, used by the two systemd timers to call
  `/api/cron/bounce-guard` and `/api/cron/process-bounces` with
  `Authorization: Bearer <secret>`.
- **Reacher email verification engine**: runs in Docker bound to `127.0.0.1:8085:8080`,
  configured in `.env.local` via `REACHER_API_URL="http://127.0.0.1:8085"`.
  Command:
  ```bash
  docker run -d --name reacher --restart unless-stopped -p 127.0.0.1:8085:8080 -e HELLO_NAME=gateways.global reacherhq/backend:latest
  ```

To verify or reset the dashboard login without knowing the current password
(Supabase service-role key is in `.env.local` on the server):
```
curl -s "$SUPABASE_URL/auth/v1/admin/users?email=operator@gateways.global" -H "apikey: $KEY" -H "Authorization: Bearer $KEY"
curl -s -X PUT "$SUPABASE_URL/auth/v1/admin/users/<id>" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -d '{"password":"<new>"}'
```

## What changed in the 2026-09-17/18 session (chronological, dense)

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

## Production Target: 20k–30k Emails / Day

The user has explicitly specified:
> **"I want the ramp stage to start with 20-50 emails per day. I want this webapp solution production ready asap. for 20k-30 emails a day"**

### Warmup Ramp Schedule (`src/lib/warmup-guard.ts`)
The ramp schedule is now configured to start conservative (20–50/day) and progressively scale up to 30,000/day:
- **Days 1–2**: 20 emails / day
- **Days 3–4**: 50 emails / day
- **Days 5–7**: 100 emails / day
- **Days 8–10**: 200 emails / day
- **Days 11–12**: 500 emails / day
- **Days 13–14**: 750–1,000 emails / day
- **Days 15–18**: 1,500–4,500 emails / day
- **Days 19–22**: 6,000–15,000 emails / day
- **Days 23–25+**: 20,000–30,000 emails / day

### What Claude Needs to Know to Make 20k–30k/day Production-Ready
To safely handle 20k–30k emails/day on this infrastructure without hitting provider rate limits (e.g. Google/Yahoo 421 deferrals or spam blocks):
1. **Drip Worker / Queue Draining**: Ensure the `blast_queue` has a background cron/worker that paces deliveries smoothly throughout the day (e.g., max 1,000–1,500 messages/hour per destination MX) rather than blasting 20,000 emails in a single concurrent burst.
2. **Postfix Concurrency & Rate Limits**: In `/opt/mailcow-dockerized/data/conf/postfix/extra.cf`, tune `default_destination_concurrency_limit` and recipient limits so Mailcow doesn't open too many simultaneous connections to Gmail (`aspmx.l.google.com`) or Yahoo, which causes temporary deferrals.
3. **Mailbox Pooling / Rotation**: Sending 30,000 emails/day from a *single* mailbox address (`dispatch@`) can trigger mailbox-level rate caps on receiving servers. Add a mailbox pool / round-robin rotation across multiple addresses (e.g., `dispatch@`, `notifications@`, `team@`, `updates@gateways.global`).
4. **Google Postmaster Tools**: Register `gateways.global` on Google Postmaster Tools via DNS TXT verification once user provides the token, to track domain reputation and spam rate during the volume ramp.

## Known-good verification pattern for this codebase

A lot of bugs in this session were **silent** — wrong content sent with no
error, suppression checks that quietly no-op'd, unsubscribes that lied about
success. The common thread: `try { await someExternalService() } catch { /*
continue anyway */ }`. Before trusting that a code path works, actually
trigger it (a real IMAP APPEND for bounce testing, a real Supabase query, a
real Listmonk API call) rather than reading the code and assuming. The
browser tool (logged in as `operator@gateways.global`) is available for
reproducing UI-reported bugs directly instead of guessing from a screenshot.

## Outstanding / not done

- **Hetzner Reverse DNS (PTR)**: User guided to update PTR for `2.28.233.244` in Hetzner Console (IPs tab) to `mx.gateways.global` (currently still showing default `clients.your-server.de`).
- **Google Postmaster Tools**: Needs DNS TXT record added to Porkbun once user creates the domain entry in Google Postmaster Console.
- **Drip Queue Worker**: At 20k-30k volume, blast campaigns must drip over time to stay under provider velocity limits.
- **Password rotation**: Handled (`@Superman7969` for mailboxes, previous generated passwords for admins).

## Standing cautions (still true, carried over)

- Never shut down/resize/delete the **other** Hetzner mail server (`mail`,
  `2.28.40.52`, ID 164763333) — unrelated live production mail for 4 other
  domains, not part of this project.
- Don't put `gateways.global` on the personal Cloudflare account — Porkbun
  only, per explicit client-privacy requirement.
- Warmup schedules reduce risk, they don't guarantee inbox placement.

