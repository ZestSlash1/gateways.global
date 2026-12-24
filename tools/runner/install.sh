#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/units.sh"
cd "$app"
test -x /usr/bin/flock
runuser -u ubuntu -- /usr/bin/node tools/runner/runner.mjs --check
for job in "${jobs[@]}"; do
  test -f "$units/conduit-$job.service"
  test -f "$units/conduit-$job.timer"
done

# The original five services stay in place, including their credentials.
# Reset ExecStart in a drop-in so the new command line contains no token.
runner() {
  cat <<EOF
[Service]
Type=oneshot
User=ubuntu
WorkingDirectory=$app
StateDirectory=conduit-runner
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
TimeoutStartSec=4h 5min
StandardOutput=journal
StandardError=journal
ExecStart=
ExecStart=/usr/bin/flock -n -E 75 /var/lib/conduit-runner/$1.lock /usr/bin/node tools/runner/runner.mjs $1
EOF
}

for job in "${jobs[@]}"; do
  dir="$units/conduit-$job.service.d"
  mkdir -p "$dir"
  { echo "$marker"; runner "${job/inbox-placement/inbox-placement-scan}"; } > "$dir/80-dispatch-runner.conf"
done
{
  echo "$marker"
  echo '[Unit]'
  echo 'Description=Dispatch verification reconciliation'
  echo 'After=conduit-dashboard.service'
  runner reconcile-verifications
} > "$units/$new.service"
cat > "$units/$new.timer" <<EOF
$marker
[Unit]
Description=Collect verification results every five minutes
[Timer]
OnCalendar=*:0/5
Persistent=true
[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now "$new.timer"
systemctl is-active "$new.timer"
