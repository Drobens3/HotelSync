#!/usr/bin/env bash
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); cd "$root" && python3 scripts/validate_docs.py
