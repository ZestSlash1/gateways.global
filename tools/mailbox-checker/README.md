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

## Pace

One probe a second across all mail servers, 20 per connection, which is about
3,600 Google addresses an hour. When a server answers "slow down" (4xx), the
checker pauses that server for 5 minutes, doubling up to an hour, and tries the
address again (3 attempts). Jobs are saved in `data/` and resume after a restart.

## Test

```
node --test checker.test.mjs
```
