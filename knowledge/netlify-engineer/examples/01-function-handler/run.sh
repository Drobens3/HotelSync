#!/usr/bin/env bash
cd "$(dirname "$0")" && node --experimental-strip-types --no-warnings invoke.mts 2>&1
