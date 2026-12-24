#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/units.sh"
if [[ -f "$units/$new.timer" ]]; then
  systemctl disable --now "$new.timer"
fi
# Do not interrupt in-flight work, clear the replay ledger, or override the
# operator's enable/disable choices for any pre-existing timer.
for path in "${managed[@]}"; do
  if [[ -f "$path" ]]; then
    unlink "$path"
  fi
done
systemctl daemon-reload
