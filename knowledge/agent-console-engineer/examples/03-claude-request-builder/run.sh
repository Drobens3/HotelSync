#!/usr/bin/env bash
cd "$(dirname "$0")" && node build_request.mjs ui-designer-apple-liquid-glass 2>&1 && node build_request.mjs documentation-validator 2>&1 | grep -E "agent|model"
