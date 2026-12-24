#!/usr/bin/env bash
# Source only from install.sh or rollback.sh. Existing timer units are untouched.
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
app=/opt/conduit-dashboard
units=/etc/systemd/system
new=conduit-reconcile-verifications
marker='# Managed by Dispatch runner v1'
jobs=(resume-blasts bounce-guard process-bounces inbox-placement warmup-advance)
managed=("$units/$new.service" "$units/$new.timer")
for job in "${jobs[@]}"; do
  managed+=("$units/conduit-$job.service.d/80-dispatch-runner.conf")
done
for path in "${managed[@]}"; do
  if [[ -L "$path" ]] || { [[ -e "$path" ]] && ! grep -qxF "$marker" "$path"; }; then
    echo "Refusing to replace unmanaged unit $path." >&2
    exit 1
  fi
done
