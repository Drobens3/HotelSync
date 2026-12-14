---
name: documentation-standards
description: "Write and validate HotelSync documentation: required files, consistent structure, cited sources, dated research, working internal links and an honest assignment checklist."
---

# Skill: Documentation Standards

**Skill name:** `documentation-standards`
**Used by:** Kai (`orchestrator`), Atlas (`agent-builder`), Rowan (`software-architect`), Echo (`documentation-validator`)

## Purpose

Keep documentation accurate, navigable and suitable as assignment evidence.

## When to use it

- Creating or editing any Markdown file.
- Before a phase commit.

## Required practices

1. Every doc starts with a title and, for research/knowledge notes, a date and source URLs.
2. Use relative links between repository files; validate them with `scripts/validate_docs.py`.
3. Status values in checklists: Not started / In progress / Done (with evidence) / Blocked (with reason).
4. Never mark work done without a file, command output or commit as evidence.
5. Keep `docs/README.md` index updated when adding docs.

## Implementation guidelines

- Prefer tables for rosters and matrices.
- Keep agent names, IDs and models identical across roster, brains, matrix and agent files.

## Security considerations

- No secrets, personal data or real guest data in docs.

## Validation checklist

- [ ] Links validate.
- [ ] Index updated.
- [ ] Dates + sources present.
- [ ] Checklist statuses evidenced.

## Relevant examples

- `knowledge/documentation-validator/examples/01-link-check/` (executed).
- `knowledge/documentation-validator/examples/02-required-files/` (executed).
