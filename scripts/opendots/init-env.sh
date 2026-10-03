#!/usr/bin/env bash
# Write an OpenDots .env from the template with fresh random tokens.
# Never overwrites an existing file. Usage: init-env.sh <template> <target>
set -euo pipefail

TEMPLATE="$1"
TARGET="$2"
if [ -e "$TARGET" ]; then
  echo "$TARGET already exists; leaving it unchanged." >&2
  exit 0
fi

secret() { openssl rand -hex 24; }

umask 077
sed \
  -e "s|^OWNER_TOKEN=.*|OWNER_TOKEN=$(secret)|" \
  -e "s|^BROWSER_SECRET=.*|BROWSER_SECRET=$(secret)|" \
  -e "s|^COMPUTER_SUPERVISOR_TOKEN=.*|COMPUTER_SUPERVISOR_TOKEN=$(secret)|" \
  -e "s|^COMPUTER_TOKEN=.*|COMPUTER_TOKEN=$(secret)|" \
  -e "s|^CONDUIT_AGENT_BRIDGE_TOKEN=.*|CONDUIT_AGENT_BRIDGE_TOKEN=$(secret)|" \
  "$TEMPLATE" > "$TARGET"
