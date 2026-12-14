#!/usr/bin/env bash
# Requires PostgreSQL 16 with the btree_gist extension available.
cd "$(dirname "$0")" && psql -X -q "${EXAMPLES_DATABASE_URL:-postgresql:///hs_examples}" -f example.sql 2>&1
