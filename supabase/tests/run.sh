#!/usr/bin/env bash
# Runs every supabase/tests/NN_*.sql against the local Supabase database.
# Each file runs in its own transaction that is rolled back, so the database is left untouched.
# Usage: bash supabase/tests/run.sh [file-pattern]      Env: DATABASE_URL (default: local stack)
set -u
cd "$(dirname "$0")"
export PGOPTIONS='--client-min-messages=notice'
DB="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
pattern="${1:-}"
pass=0; fail=0; failed=()
for f in [0-9][0-9]_*.sql; do
  [[ -n "$pattern" && "$f" != *$pattern* ]] && continue
  out="$(psql "$DB" -X -q -v ON_ERROR_STOP=1 -f "$f" 2>&1)"; rc=$?
  checks=$(printf '%s\n' "$out" | grep -c 'ok - ')
  if [[ $rc -eq 0 && $checks -gt 0 ]]; then
    printf 'PASS  %-28s (%d checks)\n' "$f" "$checks"; pass=$((pass+1))
  else
    printf 'FAIL  %-28s (exit %d, %d checks passed before failure)\n' "$f" "$rc" "$checks"
    printf '%s\n' "$out" | grep -v 'ok - ' | sed 's/^/      /'
    fail=$((fail+1)); failed+=("$f")
  fi
done
echo "----"
echo "files passed: $pass, failed: $fail"
[[ $fail -eq 0 && $pass -gt 0 ]]
