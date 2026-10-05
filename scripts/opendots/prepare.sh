#!/usr/bin/env bash
# Assemble a patched OpenDots build tree for the Conduit integration.
#
#   services/opendots           upstream submodule (pinned, never edited)
#   services/opendots-overlay   our added files, tests, patch, compose overlay
#   services/.opendots-build    generated tree (gitignored) that Docker builds
#   ops/opendots/.env           local secrets (gitignored), created on first run
#
# Usage:
#   scripts/opendots/prepare.sh              tree + local .env (dev / same-host)
#   scripts/opendots/prepare.sh --tree-only  tree only (deploy.sh ships it)
#
# Re-run after bumping the submodule or editing the overlay.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
UPSTREAM="$ROOT/services/opendots"
OVERLAY="$ROOT/services/opendots-overlay"
BUILD="$ROOT/services/.opendots-build"
ENV_DIR="$ROOT/ops/opendots"
ENV_FILE="$ENV_DIR/.env"
TREE_ONLY=0
[ "${1:-}" = "--tree-only" ] && TREE_ONLY=1

if [ ! -f "$UPSTREAM/package.json" ]; then
  echo "OpenDots submodule missing. Run: git submodule update --init services/opendots" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD"
# Copy the tracked upstream tree only (no node_modules, data, or .git).
git -C "$UPSTREAM" ls-files -z | (cd "$UPSTREAM" && xargs -0 cp --parents -t "$BUILD")
cp -r "$OVERLAY/src/." "$BUILD/src/"
cp -r "$OVERLAY/tests/." "$BUILD/tests/"
cp "$OVERLAY/compose.conduit.yml" "$OVERLAY/env.example" "$BUILD/"
mv "$BUILD/env.example" "$BUILD/conduit.env.example"

# A Windows checkout (core.autocrlf=true) adds CRs; the committed files have
# none, and the tree is built and run on Linux. -U stops Git for Windows' grep
# from hiding the CRs it is meant to find.
{ grep -rIlUZ $'\r' "$BUILD" || true; } | xargs -0 -r sed -i 's/\r$//'

# Apply the patch in a throwaway repo: the build dir is ignored by this repo,
# and a plain `git apply` would find this repo and silently skip those paths.
git -C "$BUILD" init -q
for patch in "$OVERLAY"/patches/*.patch; do
  tr -d '\r' < "$patch" | git -C "$BUILD" -c core.autocrlf=false apply --verbose
done
rm -rf "$BUILD/.git"
if grep -rIlUq $'\r' "$BUILD"; then
  echo "CRLF line endings remain in $BUILD; refusing to ship them to Linux." >&2
  exit 1
fi
if ! grep -q "conduitRoutes" "$BUILD/src/server/app.ts" \
  || ! grep -q "conduitTools" "$BUILD/src/server/dot-agent.ts" \
  || ! grep -q "createModelFetch" "$BUILD/src/server/index.ts" \
  || ! grep -q "modelFetch" "$BUILD/src/server/dot-agent.ts"; then
  echo "Overlay patches did not apply to $BUILD; refusing to continue." >&2
  exit 1
fi
echo "Build tree ready: $BUILD (OpenDots $(git -C "$UPSTREAM" rev-parse --short HEAD) + Conduit overlay)"
[ "$TREE_ONLY" = 1 ] && exit 0

[ -f "$ENV_FILE" ] || echo "Creating $ENV_FILE with fresh random tokens."
mkdir -p "$ENV_DIR"
bash "$ROOT/scripts/opendots/init-env.sh" "$OVERLAY/env.example" "$ENV_FILE"
cp "$ENV_FILE" "$BUILD/.env"
chmod 600 "$BUILD/.env"

if ! grep -Eq "^INTELLIGENCE_API_KEY=.+" "$ENV_FILE"; then
  echo "warning: INTELLIGENCE_API_KEY is empty in $ENV_FILE; Dots will stay in setup state." >&2
fi
if ! grep -Eq "^(OMNIROUTE|BONSAI|OPENAI)_API_KEY=.+" "$ENV_FILE"; then
  echo "warning: no model key in $ENV_FILE (OMNIROUTE_API_KEY, BONSAI_API_KEY, or OPENAI_API_KEY); Dots will stay in setup state." >&2
fi
