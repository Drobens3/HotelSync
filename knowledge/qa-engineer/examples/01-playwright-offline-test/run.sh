#!/usr/bin/env bash
# Uses the project's root @playwright/test (1.63.0, matches the preinstalled Chromium). One copy only: loading the
# frontend/ copy as well makes Playwright refuse to run ("did not expect test() to be called here").
cd "$(dirname "$0")"; ROOT=$(git rev-parse --show-toplevel)
"$ROOT/node_modules/.bin/playwright" test -c playwright.config.cjs 2>&1 | grep -vE "^\s*$"
