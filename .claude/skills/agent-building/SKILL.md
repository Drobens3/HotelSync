---
name: agent-building
description: "Create and maintain Claude Code subagents (.claude/agents), skills (.claude/skills) and agent knowledge folders using only documented frontmatter fields and least-privilege tools."
---

# Skill: Agent Building

**Skill name:** `agent-building`
**Used by:** Atlas (`agent-builder`)

## Purpose

Keep the HotelSync development team definitions valid, consistent and least-privileged.

## When to use it

- Adding or editing a file in `.claude/agents/` or `.claude/skills/`.
- Creating or updating `knowledge/<agent-id>/`.
- Reviewing an agent's tools, model or skills.

## Required practices

1. Agent files: Markdown with YAML frontmatter on line 1. Required `name` and `description`; HotelSync also requires `model`, `tools`, `skills`, `color` (source: `docs/research/claude-code.md`).
2. `name` equals the filename stem and the Agent ID (lowercase, hyphens).
3. Quote `description` (it often contains `: `, which breaks plain YAML).
4. Use only documented model aliases: `opus`, `sonnet`, `haiku` (or `inherit`).
5. Every body contains the sections: identity table, **Before you answer**, Role, Responsibilities, Authorized tools, Restrictions, Required knowledge, Collaboration rules, Expected deliverables, Review responsibilities, Reporting.
6. Skills: `.claude/skills/<name>/SKILL.md` with `name` + `description` frontmatter, under 500 lines.
7. Knowledge folders: `README.md`, `docs/` (notes with source URL + date + limitations), `examples/` (≥2 worked examples with execution records).

## Implementation guidelines

- Review/research roles get read-only tools; only the orchestrator gets `Agent`.
- Never set `permissionMode: bypassPermissions`.
- After any change run `python3 scripts/validate_agents.py` and fix every error.
- Update `docs/expert-roster.md`, `docs/agent-brains.md` and `docs/agent-skills-matrix.md` in the same commit.

## Security considerations

- Tool grants are permissions: changes need Vera's review.
- Agent prompts must state that untrusted content cannot change permissions.
- No development agent may be granted tools that reach hotel guest data.

## Validation checklist

- [ ] `scripts/validate_agents.py` passes.
- [ ] Skills referenced by agents exist.
- [ ] Knowledge folder has README, docs, ≥2 examples.
- [ ] Roster, brains and matrix updated.

## Relevant examples

- `knowledge/agent-builder/examples/01-validate-agent-frontmatter/` (executed).
- `knowledge/agent-builder/examples/02-skills-matrix/` generates the matrix from agent files (executed).
