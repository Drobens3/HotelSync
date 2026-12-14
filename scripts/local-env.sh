#!/usr/bin/env bash
# Writes .env.local for local development from the running local Supabase stack.
# The values are the local stack's development keys (not production secrets); .env.local is git-ignored.
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|MAILPIT_URL|DB_URL)=')"
cat > .env.local <<ENV
VITE_SUPABASE_URL=${API_URL}
VITE_SUPABASE_PUBLISHABLE_KEY=${PUBLISHABLE_KEY}
SUPABASE_URL=${API_URL}
SUPABASE_PUBLISHABLE_KEY=${PUBLISHABLE_KEY}
MAILPIT_URL=${MAILPIT_URL}
SUPABASE_DB_URL=${DB_URL}
ENV
echo "wrote .env.local (git-ignored)"
