---
name: git-workflow
description: "Follow HotelSync git practices: development branches, descriptive commits with trailers, secret scanning before commit, no force-push, no unauthorized merges, and honest push reporting."
---

# Skill: Git Workflow

**Skill name:** `git-workflow`
**Used by:** Kai (`orchestrator`), Nova (`agent-console-engineer`), Finn (`netlify-engineer`), Alex (`full-stack-engineer`), Echo (`documentation-validator`)

## Purpose

Keep the repository history safe, reviewable and honest.

## When to use it

- Committing, pushing, branching, or preparing a phase report.

## Required practices

1. Work on the assigned development branch; merge into `main` only with the owner's authorization (via PR when rules require it).
2. Before committing: run tests/lint/build, scan the diff for secrets, update README / PROGRESS / ASSIGNMENT_CHECKLIST.
3. Descriptive commit messages: what and why; one logical change per commit.
4. Never force-push, rewrite shared history, delete others' work or bypass branch protection.
5. Report branch, commit hash and URL only after the push is confirmed by the remote.

## Implementation guidelines

- Push with `git push -u origin <branch>`; retry transient network errors with backoff.
- If a push is rejected, fetch and merge — do not force.

## Security considerations

- `.env*` (except `.env.example`) is git-ignored.
- Scan for `sk-ant-`, `ghp_`, `github_pat_`, `sb_secret_`, `-----BEGIN`.

## Validation checklist

- [ ] Tests run.
- [ ] Secret scan clean.
- [ ] Docs updated.
- [ ] Push confirmed.

## Relevant examples

- `knowledge/security-engineer/examples/02-secret-scan/` (executed).
- Phase commit message template in `knowledge/orchestrator/docs/`.
