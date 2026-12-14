# Example: Required files check

**Agent:** Echo (`documentation-validator`)  
**Purpose:** Check assignment-required paths for the current phase; list later-phase paths as planned.

**Files:** `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py documentation-validator`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `required now:`
- `PLANNED netlify.toml`

## Actual output

Recorded automatically at **2026-12-14 03:13 UTC** (exit code 0):

```text
OK      knowledge/database-engineer/README.md
OK      knowledge/full-stack-engineer/README.md
OK      knowledge/documentation-validator/README.md
PLANNED netlify.toml  (later phase)
PLANNED supabase/manual/promote-super-admin.sql  (later phase)
PLANNED public/manifest.webmanifest  (later phase)
PLANNED netlify/functions  (later phase)
PLANNED supabase/migrations  (later phase)
PLANNED docs/ARCHITECTURE.md  (later phase)
PLANNED docs/SECURITY.md  (later phase)
PLANNED docs/DATABASE.md  (later phase)
PLANNED docs/API.md  (later phase)
PLANNED docs/AI_AGENTS.md  (later phase)
PLANNED docs/DEPLOYMENT.md  (later phase)
OK      docs/ROADMAP.md  (later phase)
required now: 44/44 present; later-phase paths reported, not enforced
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Later-phase paths are reported, not enforced.
