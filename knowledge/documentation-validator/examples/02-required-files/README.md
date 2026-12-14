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
- `OK      netlify.toml`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
OK      knowledge/database-engineer/README.md
OK      knowledge/full-stack-engineer/README.md
OK      knowledge/documentation-validator/README.md
OK      netlify.toml  (later phase)
OK      supabase/manual/promote-super-admin.sql  (later phase)
OK      public/manifest.webmanifest  (later phase)
OK      netlify/functions  (later phase)
OK      supabase/migrations  (later phase)
OK      docs/ARCHITECTURE.md  (later phase)
OK      docs/SECURITY.md  (later phase)
OK      docs/DATABASE.md  (later phase)
OK      docs/API.md  (later phase)
OK      docs/AI_AGENTS.md  (later phase)
OK      docs/DEPLOYMENT.md  (later phase)
OK      docs/ROADMAP.md  (later phase)
required now: 44/44 present; later-phase paths reported, not enforced
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Later-phase paths are reported, not enforced.
