# Mailbox checker (free)

Asks a recipient's own mail server whether a mailbox exists (`EHLO`, `MAIL FROM:<>`,
`RCPT TO:<address>`, `QUIT`). It never sends a message. The Dispatch dashboard calls it
over Tailscale: the dashboard server (Oracle Cloud) can't, because Oracle blocks
outbound port 25.

## What it can check

Measured from this PC's home connection on 2026-12-14:

| Mail host | Result |
|---|---|
| Google (gmail.com, Google Workspace domains) | Checked: real mailboxes get `250`, missing ones `550 5.1.1` |
| Yahoo-hosted (yahoo, aol, att, sbcglobal, bellsouth, verizon ...) | Not checkable: refuses home IPs, and accepts every address anyway |
| Comcast, iCloud, most other ISPs | Not checkable from a home IP (blocklists / reverse DNS) |

Addresses it can't check come back `unknown` with the reason (`yahoo_hosted` or
`not_checkable`). The dashboard shows them as **Unverified**, never as valid.

## Run

```
copy .env.example .env      # then set CHECKER_TOKEN
node checker.mjs
```

Or double-click `start-checker.vbs` to run it hidden (log: `data\checker.log`).
To start it at sign-in, put a shortcut to `start-checker.vbs` in `shell:startup`.

The dashboard needs, in `/opt/conduit-dashboard/.env.local`:

```
MAILBOX_CHECKER_URL=http://100.97.72.115:8790
MAILBOX_CHECKER_TOKEN=<same as CHECKER_TOKEN>
```

## Recovery and control

New jobs write an immutable header and flushed JSONL events under the private data directory. Keep existing JSON snapshots beside the journals. The worker replays both at startup, discards an incomplete trailing write and stops on corruption in an earlier event. Back up this directory before changing versions. Never commit results or the local .env.

The pool retains at most five idle sessions, keyed by the preferred DNS-selected MX. A serialized lease and a shared minimum interval cover interactive and bulk work. Google hosts share a cooldown. A refusal never rotates to another host. Rate-limit backoff survives restarts. The checker does not send DATA.

Use authenticated POST /jobs/{id}/pause, /resume or /cancel. GET /jobs/{id}?summary=1 reports counts and timing without the result payload. Cancel preserves completed checks. Pause stops additional work and resume continues with missing records.

## Test

```
node --test checker.test.mjs
```
