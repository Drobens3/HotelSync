#!/usr/bin/env bash
# Depends on example 01 having created profiles + users in the examples database.
cd "$(dirname "$0")" && psql -X -q "${EXAMPLES_DATABASE_URL:-postgresql:///hs_examples}" -f ../01-profiles-and-role-guard/example.sql >/dev/null 2>&1
psql -X -q "${EXAMPLES_DATABASE_URL:-postgresql:///hs_examples}" -f promote-super-admin.sql 2>&1
echo "--- typo in email (expect ERROR: expected to promote exactly 1 account, would promote 0)"
sed "s/first@example.test/frist@example.test/g" promote-super-admin.sql | psql -X -q "${EXAMPLES_DATABASE_URL:-postgresql:///hs_examples}" 2>&1 | grep -E "ERROR|NOTICE"
