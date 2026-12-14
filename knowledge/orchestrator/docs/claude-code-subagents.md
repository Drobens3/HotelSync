# Claude Code subagents: invocation, parallelism and nesting

**Official source(s):**
- https://code.claude.com/docs/en/sub-agents

**Date retrieved:** 2026-12-14  
**Prepared for:** Kai (`orchestrator`)

## Relevant technical information

- Subagents are Markdown files with YAML frontmatter in `.claude/agents/`; only `name` and `description` are required.
- Invoke explicitly with natural language or `@agent-<name>`; Claude also delegates automatically from `description`.
- Nested subagents: allowed up to three layers below the main conversation, only if the subagent has the `Agent` tool.
- Many subagents can run concurrently (the page states at least 20).

## Implementation guidance for HotelSync

- Kai is the only development agent with the `Agent` tool, so only Kai can fan out work.
- Launch all tasks of a wave in one message so they run in parallel.
- Pass artifacts by file path; subagent context is isolated from the main conversation.

## Known limitations

- New agent files are normally detected without a restart, but the docs still advise restarting if an agent is not found — hence the new-session step before interviews.
- Each subagent starts with its own context; it does not see prior conversation unless briefed.
