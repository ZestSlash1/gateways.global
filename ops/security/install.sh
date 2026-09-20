#!/bin/bash
# Installs the Conduit intrusion detection/response stack on gateways-global-mail.
# Run as root from this directory:  OPERATOR_IPS="1.2.3.4 5.6.7.8" ./install.sh
# Idempotent. Your current SSH client IP is always added to the never-ban list.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }

CADDYFILE=/etc/caddy/Caddyfile
ALERT_ENV=/etc/conduit-security/alert.env

# ---- never-ban list -------------------------------------------------------
ignore="127.0.0.0/8 ::1 172.16.0.0/12 10.0.0.0/8"
ignore="$ignore $(ip -o addr show scope global | awk '{print $4}' | cut -d/ -f1 | tr '\n' ' ')"
[ -n "${SSH_CONNECTION:-}" ] && ignore="$ignore ${SSH_CONNECTION%% *}"
ignore="$ignore ${OPERATOR_IPS:-}"
ignore=$(echo "$ignore" | tr -s ' ' '\n' | grep . | sort -u | tr '\n' ' ')
echo "never-ban list: $ignore"

# ---- packages ---------------------------------------------------------------
DEBIAN_FRONTEND=noninteractive apt-get install -y fail2ban python3-systemd >/dev/null

# ---- Caddy access log (JSON, headers stripped, secrets in query strings redacted) ---
install -d -o caddy -g caddy /var/log/caddy
# The log file must exist with caddy ownership BEFORE `caddy validate`: validate runs as
# root and would otherwise create it root:root 0600, which the caddy service user
# then cannot open (this broke the first install).
[ -e /var/log/caddy/access.log ] || install -m 640 -o caddy -g caddy /dev/null /var/log/caddy/access.log
chown caddy:caddy /var/log/caddy/access.log
chmod 640 /var/log/caddy/access.log
if ! grep -q 'conduit_access_log' "$CADDYFILE"; then
  cp "$CADDYFILE" "$CADDYFILE.pre-conduit-security"
  {
    cat <<'SNIP'
(conduit_access_log) {
	log {
		output file /var/log/caddy/access.log {
			roll_size 50MiB
			roll_keep 5
			roll_keep_for 720h
		}
		format filter {
			wrap json
			request>headers delete
			resp_headers delete
			request>uri query {
				replace secret REDACTED
				replace cron_secret REDACTED
				replace token REDACTED
				replace access_token REDACTED
				replace apikey REDACTED
				replace key REDACTED
			}
		}
	}
}

SNIP
    sed -E 's/^([A-Za-z0-9.-]+\.gateways\.global) \{$/\1 {\n\timport conduit_access_log/' "$CADDYFILE.pre-conduit-security"
  } > "$CADDYFILE"
fi
if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
  caddy validate --config "$CADDYFILE" --adapter caddyfile 2>&1 | tail -5
  [ -e "$CADDYFILE.pre-conduit-security" ] && cp "$CADDYFILE.pre-conduit-security" "$CADDYFILE"
  echo "caddy config failed validation - restored original, aborting" >&2; exit 1
fi
chown caddy:caddy /var/log/caddy/access.log
# Reload always (graceful): the config on disk may be ahead of the running one.
systemctl reload caddy
echo "caddy: access log enabled"

# ---- fail2ban ---------------------------------------------------------------
install -m 644 fail2ban/filter.d/*.conf /etc/fail2ban/filter.d/
install -m 644 fail2ban/action.d/*.conf /etc/fail2ban/action.d/
sed "s#__IGNOREIP__#${ignore}#" fail2ban/jail.local.tmpl > /etc/fail2ban/jail.local
chmod 644 /etc/fail2ban/jail.local

# ---- alerting -----------------------------------------------------------------
install -m 755 bin/conduit-alert /usr/local/sbin/conduit-alert
install -d -m 700 /etc/conduit-security /var/lib/conduit-security
if [ ! -e "$ALERT_ENV" ]; then
  printf 'TELEGRAM_BOT_TOKEN=\nTELEGRAM_CHAT_ID=\n' > "$ALERT_ENV"
  chmod 600 "$ALERT_ENV"
  echo "created $ALERT_ENV - fill in TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID"
fi

fail2ban-client -t >/dev/null
systemctl enable --now fail2ban >/dev/null 2>&1
systemctl restart fail2ban
sleep 3
fail2ban-client status
