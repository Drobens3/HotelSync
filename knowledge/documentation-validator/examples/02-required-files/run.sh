#!/usr/bin/env bash
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); cd "$root" && python3 scripts/check_required_files.py | tail -16
