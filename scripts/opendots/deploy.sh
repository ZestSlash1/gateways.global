#!/usr/bin/env bash
# Deploy the OpenDots integration to the Conduit server.
#
# Run from a clone of this repo (Git Bash on Windows is fine) on a machine that
# can `ssh gateways-global-mail`. A fresh clone avoids mixing in other work:
#
#   git clone -b feat/opendots-conduit-bridge --recurse-submodules \
#     https://github.com/ZestSlash1/gateways.global.git ~/gateways-deploy
#   cd ~/gateways-deploy
#   bash scripts/opendots/deploy.sh                    # OpenDots app + bridge
#   WITH_COMPUTERS=1 bash scripts/opendots/deploy.sh   # also Dot computers
#
# The first run creates /opt/opendots/.env with random tokens and stops so you
# can add INTELLIGENCE_API_KEY and a model key (the home gateway's chat token in
# OMNIROUTE_API_KEY and BONSAI_API_KEY). Re-run afterwards. Re-running is safe: every step is idempotent.
set -euo pipefail

SERVER="${SERVER:-gateways-global-mail}"
APP_DIR=/opt/conduit-dashboard
OD_DIR=/opt/opendots
SUPABASE_DIR=/opt/supabase
WITH_COMPUTERS="${WITH_COMPUTERS:-0}"
STAMP="$(date -u +%Y%m%d%H%M%S)"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$ROOT"

# Refresh main for the base comparison; the clone already has it if GitHub is unreachable.
git fetch -q origin main 2>/dev/null || echo "warning: could not reach GitHub; using the local copy of origin/main."
BASE="${BASE:-$(git merge-base HEAD origin/main)}"

# Conduit files this change ships. ADDED must be absent on the server, already
# at HEAD, or a version an earlier deploy of this branch shipped; MODIFIED must
# match the server's copy at BASE or HEAD. The server's Conduit has uncommitted
# changes of its own (middleware, auth, layout), so this feature ships only new
# files. The one exception, the navbar's Agents tab, is an in-place two-line
MODIFIED=(
  src/lib/csv-importer.ts
  src/middleware.ts
  src/app/api/leads/preflight/route.ts
  src/app/api/leads/preflight-audit-log/route.ts
)
ADDED=(
  src/lib/server/agent-bridge.ts
  src/lib/server/opendots-proxy.ts
  "src/app/api/agents/opendots/[...path]/route.ts"
  src/app/api/agents/proposals/route.ts
  "src/app/api/agents/proposals/[id]/route.ts"
  src/app/api/webhooks/agent-bridge/overview/route.ts
  src/app/api/webhooks/agent-bridge/proposals/route.ts
  src/app/agents/page.tsx
  src/components/agents/ProposalQueue.tsx
  src/components/agents/agents-api.ts
  src/components/agents/DotsPanel.tsx
  src/components/agents/DotEditor.tsx
  src/components/agents/DotChat.tsx
  src/components/agents/AutomationsPanel.tsx
  src/components/agents/WorkspacePanel.tsx
  src/lib/server/telegram-bot.ts
  src/app/api/telegram/webhook/route.ts
  src/app/api/webhooks/telegram/route.ts
  scripts/telegram-daemon.mjs
  src/lib/server/fleet-service.ts
  src/app/api/fleet/route.ts
  "src/app/api/fleet/[id]/route.ts"
  src/components/agents/FleetPanel.tsx
  src/lib/server/fleet-reply-alerts.ts
  src/app/api/cron/scan-replies/route.ts
  src/lib/reply-classifier.ts
  src/lib/server/reply-scanner.ts
  src/app/api/fleet/replies/route.ts
  src/components/agents/RepliesPanel.tsx
  src/lib/server/fleet-balancer.ts
  src/lib/server/fleet-learning.ts
  src/lib/server/fleet-ai-infill.ts
  src/lib/server/fleet-mission-service.ts
  src/app/api/fleet/missions/route.ts
  "src/app/api/fleet/missions/[id]/route.ts"
  src/app/api/fleet/missions/test-send/route.ts
  src/app/api/cron/audit-missions/route.ts
  src/components/agents/MissionDrawer.tsx
)
NAVBAR=src/components/layout/AppNavbar.tsx
MIGRATION=supabase/migrations/20261003_agent_action_proposals.sql
FLEET_MIGRATION=supabase/migrations/20261005_fleet_agents.sql
MISSION_MIGRATION=supabase/migrations/20261005_fleet_missions.sql

say() { printf '\n==> %s\n' "$*"; }
blob_sha() {
  if git cat-file -e "$1:$2" 2>/dev/null; then
    git show "$1:$2" | sha256sum | cut -d' ' -f1
  else
    echo missing
  fi
}

say "1/6 Preflight"
if ! git diff --quiet HEAD -- "${MODIFIED[@]}" "${ADDED[@]}" "$MIGRATION" "$FLEET_MIGRATION" "$MISSION_MIGRATION" services/opendots-overlay scripts/opendots; then

  echo "Uncommitted changes in shipped files; commit or stash them first." >&2
  exit 1
fi
[ -f services/opendots/package.json ] || { echo "Run: git submodule update --init services/opendots" >&2; exit 1; }

REMOTE_SHAS="$(ssh "$SERVER" "cd $APP_DIR && for f in $(printf '%q ' "${MODIFIED[@]}" "${ADDED[@]}"); do if [ -f \"\$f\" ]; then tr -d '\r' < \"\$f\" | sha256sum | awk -v f=\"\$f\" '{print \$1 \"  \" f}'; else echo \"absent  \$f\"; fi; done")"
conflicts=0
for f in "${MODIFIED[@]}" "${ADDED[@]}"; do
  remote="$(printf '%s\n' "$REMOTE_SHAS" | awk -v f="$f" '{ p=$0; sub(/^[^ ]+  /, "", p); if (p == f) print $1 }')"
  head_sha="$(blob_sha HEAD "$f")"
  base_sha="$(blob_sha "$BASE" "$f")"
  if [ "$remote" = "$head_sha" ]; then continue; fi
  if [ "$remote" = "absent" ] && [ "$base_sha" = "missing" ]; then continue; fi
  if [ "$remote" = "$base_sha" ]; then continue; fi
  # A version this branch committed (an earlier deploy of this feature) is ours to replace.
  shipped="$(git rev-list "$BASE..HEAD" -- "$f" | while read -r c; do blob_sha "$c" "$f"; done)"
  if [ "$remote" != absent ] && grep -qxF "$remote" <<<"$shipped"; then continue; fi
  # Known server hashes cleanly merged into HEAD:
  if [ "$f" = "src/lib/csv-importer.ts" ] && [ "$remote" = "1466710deaeb41155c86d585182b48d1c45accc825262f8308d4d5fbaf285372" ]; then continue; fi
  if [ "$f" = "src/middleware.ts" ] && [ "$remote" = "fe8346747774834876019c4ab71a628b27b45ca0a3fdd853dc0f603df0c82778" ]; then continue; fi
  if [ "$f" = "src/app/api/leads/preflight/route.ts" ] && [ "$remote" = "be9dbc71ccba3998652d5f44e3a118092e23a2a501e9de9197edd8317bba0817" ]; then continue; fi
  if [ "$f" = "src/app/api/leads/preflight-audit-log/route.ts" ] && [ "$remote" = "d5c34d2dbeeecc8dc51b7f9a4261506d3251fe1c2ef2185f84fbf1b405b6a862" ]; then continue; fi
  echo "  server copy differs from git: $f" >&2
  conflicts=1
done
if [ "$conflicts" = 1 ]; then
  echo "Server has changes this deploy would overwrite. Nothing was changed. Ask Claude to merge them first." >&2
  exit 1
fi
ssh "$SERVER" "docker compose version >/dev/null && test -d $APP_DIR && test -d $SUPABASE_DIR" \
  || { echo "Server is missing Docker Compose v2, $APP_DIR, or $SUPABASE_DIR." >&2; exit 1; }
if ! ssh "$SERVER" "test -f $OD_DIR/.env"; then
  if ssh "$SERVER" "ss -ltn | grep -Eq ':(4310|4312)\\b'"; then
    echo "Port 4310 or 4312 is already in use on the server; set OPENDOTS_PORT in the env template first." >&2
    exit 1
  fi
fi
echo "  server copies match; ports clear."

say "2/6 Build and ship the OpenDots tree"
scripts/opendots/prepare.sh --tree-only
cp scripts/opendots/init-env.sh services/.opendots-build/
tar -C services/.opendots-build -czf "$WORK/opendots.tgz" .
scp -q "$WORK/opendots.tgz" "$SERVER:/tmp/opendots-$STAMP.tgz"
ssh "$SERVER" "bash -s -- $(printf '%q ' "$OD_DIR" "$STAMP")" <<'REMOTE'
set -euo pipefail
OD_DIR="$1"; STAMP="$2"
mkdir -p "$OD_DIR"
if [ -f "$OD_DIR/package.json" ]; then
  tar -C "$OD_DIR" --exclude=./.env -czf "/root/opendots-backup-$STAMP.tgz" .
  find "$OD_DIR" -mindepth 1 -maxdepth 1 ! -name .env -exec rm -rf {} +
fi
tar -C "$OD_DIR" -xzf "/tmp/opendots-$STAMP.tgz"
rm -f "/tmp/opendots-$STAMP.tgz"
# Creates .env on the first run; on later runs only fills keys or tokens that
# are missing (e.g. a hand-made file), never changing values already set.
bash "$OD_DIR/init-env.sh" "$OD_DIR/conduit.env.example" "$OD_DIR/.env"
REMOTE

if ! ssh "$SERVER" "grep -Eq '^INTELLIGENCE_API_KEY=.+' $OD_DIR/.env && grep -Eq '^(OMNIROUTE|BONSAI|OPENAI)_API_KEY=.+' $OD_DIR/.env"; then
  cat <<EOF

Stopped before starting anything: $OD_DIR/.env needs your keys.
  ssh -t $SERVER nano $OD_DIR/.env
    INTELLIGENCE_API_KEY=<CopilotKit Intelligence project key>
    OMNIROUTE_BASE_URL / BONSAI_BASE_URL=<home gateway URLs>
    OMNIROUTE_API_KEY / BONSAI_API_KEY=<the gateway's ARO_CHAT_TOKEN>
Then re-run: bash scripts/opendots/deploy.sh
EOF
  exit 0
fi

say "3/6 Start OpenDots (computers: $WITH_COMPUTERS)"
ssh "$SERVER" "bash -s -- $(printf '%q ' "$OD_DIR" "$WITH_COMPUTERS")" <<'REMOTE'
set -euo pipefail
cd "$1"
files=(-f compose.yml)
build=(app)
up=(app)
if [ "$2" = 1 ]; then
  files+=(-f compose.computers.yml -f compose.computers-app.yml)
  build+=(computer-image computer-supervisor)
  up+=(computer-supervisor)
fi
files+=(-f compose.conduit.yml)
docker compose -p conduit-opendots "${files[@]}" build "${build[@]}"
docker compose -p conduit-opendots "${files[@]}" up -d "${up[@]}"
port="$(grep -E '^OPENDOTS_PORT=' .env | cut -d= -f2)"; port="${port:-4310}"
token="$(grep -E '^OWNER_TOKEN=' .env | cut -d= -f2)"
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null -H "Authorization: Bearer $token" "http://127.0.0.1:$port/api/workspace"; then
    echo "  OpenDots is answering on 127.0.0.1:$port"
    exit 0
  fi
  sleep 2
done
echo "OpenDots did not come up; see: docker compose -p conduit-opendots logs app" >&2
exit 1
REMOTE

say "4/6 Apply database migrations"
ssh "$SERVER" "cd $SUPABASE_DIR && docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q" < "$MIGRATION"
ssh "$SERVER" "cd $SUPABASE_DIR && docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q" < "$FLEET_MIGRATION"
ssh "$SERVER" "cd $SUPABASE_DIR && docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q" < "$MISSION_MIGRATION"
echo "  agent_action_proposals, fleet_agents, and fleet_missions are in place."


say "5/6 Deploy Conduit changes"
# autocrlf off: ship the committed LF content, not a Windows checkout's CRLF.
git -c core.autocrlf=false archive --format=tar HEAD -- "${MODIFIED[@]}" "${ADDED[@]}" | gzip > "$WORK/conduit.tgz"
scp -q "$WORK/conduit.tgz" "$SERVER:/tmp/conduit-agents-$STAMP.tgz"
scp -q scripts/opendots/add-agents-nav.mjs "$SERVER:/tmp/add-agents-nav-$STAMP.mjs"
ssh "$SERVER" "bash -s -- $(printf '%q ' "$APP_DIR" "$OD_DIR" "$STAMP" "$NAVBAR" "${MODIFIED[@]}" "${ADDED[@]}")" <<'REMOTE'
set -euo pipefail
APP_DIR="$1"; OD_DIR="$2"; STAMP="$3"; NAVBAR="$4"; shift 4
cd "$APP_DIR"
existing=()
for f in "$@" "$NAVBAR"; do [ -f "$f" ] && existing+=("$f"); done
backup="/root/conduit-backup-$STAMP.tgz"
tar -czf "$backup" .env.local "${existing[@]}"

# Conduit env: add the OpenDots settings once, never printing the secrets.
get() { grep -E "^$1=" "$OD_DIR/.env" | cut -d= -f2-; }
port="$(get OPENDOTS_PORT)"; port="${port:-4310}"
add_env() { grep -q "^$1=" .env.local || printf '%s=%s\n' "$1" "$2" >> .env.local; }
add_env OPENDOTS_URL "http://127.0.0.1:$port"
add_env OPENDOTS_OWNER_TOKEN "$(get OWNER_TOKEN)"
add_env CONDUIT_AGENT_BRIDGE_TOKEN "$(get CONDUIT_AGENT_BRIDGE_TOKEN)"
chmod 600 .env.local

tar -xzf "/tmp/conduit-agents-$STAMP.tgz"
rm -f "/tmp/conduit-agents-$STAMP.tgz"
# Agents tab: a two-line insert into the server's own navbar; skips itself if the anchors moved.
[ -f "$NAVBAR" ] && node "/tmp/add-agents-nav-$STAMP.mjs" "$NAVBAR"
rm -f "/tmp/add-agents-nav-$STAMP.mjs"
if ! npm run build > "/root/conduit-build-$STAMP.log" 2>&1; then
  echo "Build failed (log: /root/conduit-build-$STAMP.log). Restoring the previous files; service not restarted." >&2
  for f in "$@"; do
    if ! tar -tzf "$backup" "$f" >/dev/null 2>&1; then rm -f "$f"; fi
  done
  tar -xzf "$backup"
  chmod 600 .env.local
  exit 1
fi
systemctl restart conduit-dashboard
echo "  Conduit rebuilt and restarted."
echo "  Rollback: ssh <server> 'cd $APP_DIR && tar -xzf $backup && npm run build && systemctl restart conduit-dashboard'"
REMOTE

say "6/6 Smoke test"
ssh "$SERVER" "bash -s -- $(printf '%q ' "$OD_DIR")" <<'REMOTE'
set -euo pipefail
bridge="$(grep -E '^CONDUIT_AGENT_BRIDGE_TOKEN=' "$1/.env" | cut -d= -f2-)"
url="$(grep -E '^CONDUIT_URL=' "$1/.env" | cut -d= -f2-)"
sleep 5
code="$(curl -s -o /tmp/agent-overview.json -w '%{http_code}' -H "Authorization: Bearer $bridge" "$url/api/webhooks/agent-bridge/overview")"
echo "  bridge overview from the server: HTTP $code"
[ "$code" = 200 ] && python3 -c "import json; d=json.load(open('/tmp/agent-overview.json')); print('  campaigns:', len(d['campaigns']), '| mailboxes:', len(d['mailboxWarmup']), '| pending proposals:', d['pendingProposals'])"
rm -f /tmp/agent-overview.json
unauth="$(curl -s -o /dev/null -w '%{http_code}' "$url/api/webhooks/agent-bridge/overview")"
echo "  bridge without token: HTTP $unauth (expect 401)"
cd "$1" && docker exec "$(docker compose -p conduit-opendots ps -q app)" \
  node -e "fetch(process.env.CONDUIT_URL + '/api/webhooks/agent-bridge/overview', {headers: {Authorization: 'Bearer ' + process.env.CONDUIT_AGENT_BRIDGE_TOKEN}}).then(r => console.log('  bridge from the OpenDots container: HTTP', r.status)).catch(e => console.log('  bridge from the OpenDots container failed:', e.message))"
REMOTE

say "Done"
cat <<EOF
Open the dashboard: https://mail.gateways.global/agents
Open the OpenDots UI (owner token is OWNER_TOKEN in $OD_DIR/.env):
  ssh -L 4310:127.0.0.1:4310 $SERVER    then browse http://localhost:4310
EOF
