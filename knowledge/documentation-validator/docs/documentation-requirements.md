# Documentation requirements (assignment)

**Official source(s):**
- https://code.claude.com/docs/en/sub-agents
- https://code.claude.com/docs/en/skills

**Date retrieved:** 2026-12-14  
**Prepared for:** Echo (`documentation-validator`)

## Relevant technical information

- Required: .claude/agents (15), .claude/skills (24), knowledge/<agent>/ (README, docs, examples), docs/expert-roster.md, docs/agent-brains.md, docs/agent-skills-matrix.md, docs/ASSIGNMENT_CHECKLIST.md, CLAUDE.md, netlify.toml (Phase 3).
- Research docs need: sources, date, findings, limitations, implications, recommendation, open questions, blockers.

## Implementation guidance for HotelSync

- Run `scripts/validate_docs.py` and `scripts/check_required_files.py` before each phase commit.

## Known limitations

- External link checks may be blocked by the network; report as 'unverified', never as broken.
