#!/usr/bin/env bash
# Uses @playwright/test 1.63.0 installed in frontend/node_modules (matches the preinstalled Chromium).
cd "$(dirname "$0")"; FE=$(git rev-parse --show-toplevel)/frontend
NODE_PATH=$FE/node_modules "$FE/node_modules/.bin/playwright" test -c playwright.config.cjs 2>&1 | grep -vE "^\s*$"
