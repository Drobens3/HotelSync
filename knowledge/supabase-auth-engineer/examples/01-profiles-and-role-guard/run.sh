#!/usr/bin/env bash
cd "$(dirname "$0")" && psql -X -q "${EXAMPLES_DATABASE_URL:-postgresql:///hs_examples}" -f example.sql 2>&1 | grep -v "^NOTICE\|simulate_login\|^-*$\|^ *$\|(1 row)"
