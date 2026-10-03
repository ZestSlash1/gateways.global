#!/usr/bin/env bash
# Create or complete an OpenDots .env from the template.
#   - No file yet: copy the template.
#   - Any template key missing from the file is appended with its template value.
#   - Empty token values get fresh random secrets.
# Existing non-empty values are never changed or printed, so this is safe to run
# on every deploy, including over a hand-made .env.
# Usage: init-env.sh <template> <target>
set -euo pipefail

TEMPLATE="$1"
TARGET="$2"
TOKENS=(OWNER_TOKEN BROWSER_SECRET COMPUTER_SUPERVISOR_TOKEN COMPUTER_TOKEN CONDUIT_AGENT_BRIDGE_TOKEN)

umask 077
if [ ! -e "$TARGET" ]; then
  tr -d '\r' < "$TEMPLATE" > "$TARGET"
else
  # A Windows editor may have saved CRLF; values must not end in \r.
  sed -i 's/\r$//' "$TARGET"
fi

while IFS= read -r line; do
  case "$line" in '' | '#'*) continue ;; esac
  key="${line%%=*}"
  grep -q "^${key}=" "$TARGET" || printf '%s\n' "$line" >> "$TARGET"
done < <(tr -d '\r' < "$TEMPLATE")

for key in "${TOKENS[@]}"; do
  if grep -q "^${key}=$" "$TARGET"; then
    sed -i "s|^${key}=$|${key}=$(openssl rand -hex 24)|" "$TARGET"
  fi
done
chmod 600 "$TARGET"
