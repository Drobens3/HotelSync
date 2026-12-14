#!/usr/bin/env bash
# Installs axe-core (npm registry) into a cache dir outside the repo on first run.
cd "$(dirname "$0")"; CACHE=${AXE_CACHE:-/tmp/hotelsync-axe-cache}
[ -f "$CACHE/node_modules/axe-core/axe.min.js" ] || npm install --silent --no-save --prefix "$CACHE" axe-core@4 >/dev/null 2>&1
echo "axe-core $(node -p "require('$CACHE/node_modules/axe-core/package.json').version")"
AXE_PATH=$CACHE/node_modules/axe-core/axe.min.js NODE_PATH=$(npm root -g) node smoke.mjs 2>&1
