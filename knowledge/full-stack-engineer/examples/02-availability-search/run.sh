#!/usr/bin/env bash
# Node >= 22.6 can run TypeScript by stripping types.
cd "$(dirname "$0")" && node --experimental-strip-types --no-warnings test.mts 2>&1
