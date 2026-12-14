# Claude Code Subagents and Skills — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (WebFetch of official docs) for Atlas (agent-builder) and Kai (orchestrator)

## Official sources

- https://code.claude.com/docs/en/sub-agents (read; the first ~80k of ~114k characters were read verbatim, the remainder via a model summary)
- https://code.claude.com/docs/en/skills (read; the first ~80k of ~112k characters were read verbatim, the remainder via a model summary)

## Relevant findings

### Subagent file locations and precedence (sub-agents)

Precedence, highest first:

1. Managed settings (organization-wide)
2. `--agents` CLI flag (session only, JSON)
3. `.claude/agents/` (current project)
4. `~/.claude/agents/` (all projects)
5. Plugin `agents/` directory

When two definitions share a name, the higher-priority location wins. Both agent directories are scanned recursively. A subagent's identity comes only from its `name` field, not from the filename. Project agents are discovered by walking up from the working directory to the repository root.

### File format (sub-agents)

A subagent is a Markdown file with YAML frontmatter between `---` markers. The Markdown body becomes the subagent's system prompt. "Only `name` and `description` are required." Field names are camelCase and must match exactly. Unknown fields are ignored without error.

| Field | Values / notes |
|---|---|
| `name` | Required. Max 256 chars, no `:`, cannot start with `-`. |
| `description` | Required. Tells Claude when to delegate. Phrases such as "use proactively" are suggested for automatic delegation. |
| `tools` | Comma-separated string or YAML list. Inherits all available tools if omitted. |
| `disallowedTools` | Applied first; `tools` then resolves against what remains. |
| `model` | `sonnet`, `opus`, `haiku`, `fable`, a full model ID (e.g. `claude-opus-5-5`), or `inherit`. |
| `permissionMode` | `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`, `manual` (alias of `default`). |
| `skills` | Skills whose **full content is injected at startup** (first 32 distinct names). Preloading only; other skills can still be invoked through the Skill tool. Skills with `disable-model-invocation: true` cannot be preloaded. |
| `memory` | `user`, `project`, or `local`. |
| `color` | `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`. |
| other | `maxTurns`, `autoCompactWindow`, `mcpServers`, `hooks`, `background`, `omitClaudeMd`, `effort`, `isolation` (`worktree`), `initialPrompt`, `experimental`. |

A file is **skipped** when it has no `name`, the opening `---` is not on the first line, `name` is invalid, `description` is missing, or the YAML does not parse.

A startup warning appears when the combined descriptions of all agents exceed 15,000 tokens. The docs say to "Keep descriptions brief."

### Invocation (sub-agents)

- Natural language: "Use the test-runner subagent to fix failing tests".
- @-mention: typed as `@agent-<name>` (displayed as `@"name (agent)"`).
- Session-wide: `claude --agent <name>`, or `"agent": "<name>"` in `.claude/settings.json`.
- Automatic delegation is driven by `description`.
- Loading: changes to `.claude/agents/` are detected "within a few seconds… no restart needed", but the quickstart still says "If Claude can't find the new subagent, restart Claude Code."

### Nesting (sub-agents)

Nesting is allowed by default, "up to three layers below the main conversation". It requires `Agent` in the subagent's `tools`. The environment variable `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` changes the depth (`1` disables nesting).

### Tool names (sub-agents)

Named on the page: `Read`, `Grep`, `Glob`, `LSP`, `Bash`, `PowerShell`, `Edit`, `Write`, `NotebookEdit`, `WebFetch`, `WebSearch`, `TodoWrite`, `Skill`, `ToolSearch`, `EnterWorktree`, `ExitWorktree`, `Monitor`, `TaskStop`, `SendMessage`, `Agent`. MCP tools use `mcp__<server>__*`. The page does not give a complete catalogue. Subagents cannot use `AskUserQuestion`, `EnterPlanMode`, or `ExitPlanMode`.

### Skills (skills)

- Project skills live at `.claude/skills/<skill-name>/SKILL.md`; personal skills at `~/.claude/skills/<skill-name>/SKILL.md`.
- "All fields are optional. Only `description` is recommended." `name` defaults to the directory name.
- Supported frontmatter: `name`, `description`, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context` (`fork`), `agent`, `background`, `hooks`, `paths`, `shell`, `metadata`, `license`, `compatibility`.
- The combined `description` and `when_to_use` are truncated at 1,536 characters in the skill listing.
- Progressive disclosure: only descriptions sit in context; the full body loads when the skill is invoked. Supporting files (for example `reference.md`, `scripts/`) load only when SKILL.md links to them. `${CLAUDE_SKILL_DIR}` resolves to the skill's directory.
- "Keep `SKILL.md` under 500 lines."
- Invocation: `/skill-name`, or Claude loads a skill automatically when its description matches. If a new skill does not appear, run `/reload-skills`.

## Technical limitations

- Subagents are a feature of the Claude Code CLI/IDE runtime. A deployed web app does **not** execute `.claude/agents/*.md` by itself; it has to read these files and reproduce the behavior (system prompt, model, skills) through the Claude API.
- `tools` names apply to the Claude Code runtime only. They do not map to API tool definitions.
- Preloaded skills count toward each subagent's context window.

## Architecture implications for HotelSync

1. `.claude/agents/*.md` is the **single source of truth** for the development team. A build-time script (`scripts/build-agent-registry`) should parse the frontmatter and body into a validated JSON registry for the Development Agent Console, so the console cannot drift from the files.
2. The console must map Claude Code aliases (`opus`, `sonnet`, `haiku`) to explicit API model IDs (see `claude-api.md`).
3. Agents need the `skills:` field so that skills are preloaded in Claude Code. The console must load the same SKILL.md bodies server-side.
4. Keep agent descriptions short (15 agents × ~60–100 words stays well under the 15k-token warning).

## Recommended implementation

- One file per agent at `.claude/agents/<agent-id>.md` with `name`, `description`, `model`, `tools`, `skills`, and `color`.
- Use read-only tool sets (`Read, Grep, Glob, WebFetch, WebSearch`) for review/research roles. Grant `Edit, Write, Bash` only to implementation roles. Grant `Agent` only to the orchestrator.
- Store skills at `.claude/skills/<skill>/SKILL.md` with `name` and `description` frontmatter, kept under 500 lines.
- Each agent body begins with a mandatory **"Before you answer"** section that points to `knowledge/<agent-id>/`.

## Open questions and decisions

- **Decision:** we will not set `permissionMode: bypassPermissions` on any agent.
- **Open:** whether to use `memory: project` for long-lived agent notes. Deferred; the knowledge folders already serve this purpose and are reviewable in Git.

## Research blockers

- None for these two pages. The tails of both pages were read only through a summary.
