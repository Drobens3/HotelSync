# Subagent frontmatter reference

**Official source(s):**
- https://code.claude.com/docs/en/sub-agents

**Date retrieved:** 2026-12-14  
**Prepared for:** Atlas (`agent-builder`)

## Relevant technical information

- Fields: `name` (required, ≤256 chars, no `:`), `description` (required), `tools`, `disallowedTools`, `model` (`sonnet`, `opus`, `haiku`, `fable`, full ID, `inherit`), `permissionMode`, `skills`, `mcpServers`, `hooks`, `memory`, `color`, `maxTurns`, `effort`, `isolation`, `background`.
- Unknown fields are ignored silently; a file is skipped if frontmatter is missing/invalid or `description` is absent.
- `skills` injects full skill content at startup (max 32 names).
- Startup warning when combined descriptions exceed 15,000 tokens.

## Implementation guidance for HotelSync

- Quote descriptions in YAML.
- Run `python3 scripts/validate_agents.py` after every change.
- Never use `bypassPermissions`.

## Known limitations

- The docs do not provide a complete tool-name catalogue; the validator keeps an explicit allow-list.
