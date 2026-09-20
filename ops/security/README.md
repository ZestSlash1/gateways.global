# Conduit intrusion detection & response

Runs on `gateways-global-mail` (host level, independent of the app). Installed 2026-09-21.

**Detect** - Caddy writes a JSON access log (`/var/log/caddy/access.log`, headers stripped,
`secret`/`token`/`key` query values redacted). fail2ban watches it plus the SSH journal.

| Jail | Trigger | Ban |
|---|---|---|
| `sshd` (aggressive) | 4 failed/probing SSH attempts in 10m | 1h, escalating |
| `conduit-auth` | 8 failed logins to `db.` `/auth/v1/*`, or 8 bad Studio basic-auth in 10m | 1h, escalating |
| `conduit-flood` | 40 x 401/403 in 2m on `mail.`/`db.`/`listmonk.` (token guessing, forged cookies, cron-secret guessing) | 1h, escalating |
| `conduit-scanner` | 3 recon probes in 10m (`/.env`, `/wp-login.php`, `/phpmyadmin`, `../`, `*.php`...) | 24h, escalating |

Repeat offenders double each time (cap 30d), counted across all jails.
`mx.gateways.global` (mailcow) is excluded from the web jails; mailcow's own netfilter guards it.

**Restrict** - bans are nftables drops at `prerouting`, so they cover every port including
Docker-published mail ports (25/465/587/993).

**Alert** - `/usr/local/sbin/conduit-alert` posts to Telegram on every ban (with the
attacker's last requests). Flood-controlled: max 8 alerts / 5 min, then one summary.

## One-time: enable Telegram alerts
1. In Telegram, message `@BotFather` -> `/newbot` -> copy the token.
2. Message your new bot once, then open `https://api.telegram.org/bot<TOKEN>/getUpdates`
   and copy `message.chat.id`.
3. On the server, put both in the root-only file and test:
```
ssh gateways-global-mail
nano /etc/conduit-security/alert.env      # TELEGRAM_BOT_TOKEN=... / TELEGRAM_CHAT_ID=...
conduit-alert test
```
Until this is done, bans still happen; alerts are only written to `journalctl -t conduit-alert`.

## Never-ban list (lockout protection)
`/etc/fail2ban/jail.local` -> `ignoreip`. Contains loopback, the server's own IPs (the app
calls `db.gateways.global` through its public IP - banning that would take the app down),
Docker/private ranges, and the SSH IP the installer ran from. **If your home IP changes
it is not on the list.** To add one: re-run `OPERATOR_IPS="x.x.x.x" ./install.sh` from this
directory on the server. If you lock yourself out, use the Hetzner web console:
```
fail2ban-client banned                 # who is banned
fail2ban-client unban <ip>
fail2ban-client unban --all
```

## Operate
```
fail2ban-client status conduit-scanner      # per-jail state
fail2ban-regex /var/log/caddy/access.log conduit-flood   # test a filter
journalctl -t conduit-alert -n 20           # alert history
```

## Uninstall
```
systemctl disable --now fail2ban && nft delete table inet f2b-table
cp /etc/caddy/Caddyfile.pre-conduit-security /etc/caddy/Caddyfile && systemctl reload caddy
```

## Known limits
- Detects by IP. A distributed low-and-slow attack under the thresholds will not trip it.
- Does not alert on a *successful* SSH login from a new IP (worth adding next).
- Thresholds for 401/403 sit above what an expired browser session generates; tune in
  `jail.local.tmpl` if you see false positives.
