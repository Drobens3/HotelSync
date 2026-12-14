#!/usr/bin/env bash
# Mocked tests always run. The LIVE test runs too (LIVE=1); in this cloud container Node's
# built-in fetch must be told to use the HTTPS proxy (NODE_USE_ENV_PROXY=1, Node >= 22.21).
cd "$(dirname "$0")" && LIVE=1 NODE_USE_ENV_PROXY=1 node --no-warnings test.mjs 2>&1
