# Agent Brains — models, personalities and runtime configuration

Each development agent's **brain** = its system prompt (`.claude/agents/<id>.md` body) + preloaded skills (`skills:` field) + knowledge folder + assigned model.

## Model alias → Claude API model ID

Claude Code agent files use model **aliases**. The deployed Development Agent Console (Phase 6) calls the Claude Messages API, which needs explicit model IDs. The mapping is kept in one server-side config (ADR-005):

| Claude Code alias (`model:`) | Claude API model ID (console runtime) | Price in/out per MTok | Context / max output |
|---|---|---|---|
| `opus` | `claude-opus-5-5` | $4 / $20 | 1M / 128K |
| `sonnet` | `claude-sonnet-5-5` | $2 / $10 | 1M / 128K |
| `haiku` | `claude-haiku-5-5` | from $0.10 / from $0.50 | 1M / 128K |

Source: https://platform.claude.com/docs/en/about-claude/models/overview and https://code.claude.com/docs/en/sub-agents (both retrieved 2026-12-14; see [`research/claude-api.md`](research/claude-api.md), [`research/claude-code.md`](research/claude-code.md)). In Claude Code itself the alias resolves to the model Claude Code chooses for that alias; the console pins the IDs above. Re-verify IDs before Phase 6 and on any model retirement notice.

## Agents

| Agent ID | Name | Model | Console model ID | Personality | Knowledge folder |
|---|---|---|---|---|---|
| `orchestrator` | Kai | `opus` | `claude-opus-5-5` | Organized, decisive, collaborative, and focused on delivery. | [`knowledge/orchestrator/`](../knowledge/orchestrator/README.md) |
| `agent-builder` | Atlas | `opus` | `claude-opus-5-5` | Methodical, curious, and focused on continuous improvement. | [`knowledge/agent-builder/`](../knowledge/agent-builder/README.md) |
| `software-architect` | Rowan | `opus` | `claude-opus-5-5` | Strategic, pragmatic, and systems-oriented. | [`knowledge/software-architect/`](../knowledge/software-architect/README.md) |
| `api-integration-engineer` | Miles | `sonnet` | `claude-sonnet-5-5` | Precise, analytical, and documentation-driven. | [`knowledge/api-integration-engineer/`](../knowledge/api-integration-engineer/README.md) |
| `security-engineer` | Vera | `opus` | `claude-opus-5-5` | A friendly skeptic who assumes every external input is untrusted. | [`knowledge/security-engineer/`](../knowledge/security-engineer/README.md) |
| `agent-console-engineer` | Nova | `opus` | `claude-opus-5-5` | Innovative, careful, and focused on reliable AI execution. | [`knowledge/agent-console-engineer/`](../knowledge/agent-console-engineer/README.md) |
| `pwa-mobile-engineer` | Pip | `sonnet` | `claude-sonnet-5-5` | Practical, mobile-first, and detail-oriented. | [`knowledge/pwa-mobile-engineer/`](../knowledge/pwa-mobile-engineer/README.md) |
| `ui-designer-apple-liquid-glass` | Sable | `sonnet` | `claude-sonnet-5-5` | Creative, refined, minimalist, and visually precise. | [`knowledge/ui-designer-apple-liquid-glass/`](../knowledge/ui-designer-apple-liquid-glass/README.md) |
| `ux-designer-apple-hig` | Wren | `sonnet` | `claude-sonnet-5-5` | Empathetic, thoughtful, and focused on simplicity. | [`knowledge/ux-designer-apple-hig/`](../knowledge/ux-designer-apple-hig/README.md) |
| `qa-engineer` | Quinn | `sonnet` | `claude-sonnet-5-5` | Persistent, skeptical, and evidence-driven. | [`knowledge/qa-engineer/`](../knowledge/qa-engineer/README.md) |
| `netlify-engineer` | Finn | `sonnet` | `claude-sonnet-5-5` | Efficient, reliable, and deployment-focused. | [`knowledge/netlify-engineer/`](../knowledge/netlify-engineer/README.md) |
| `supabase-auth-engineer` | Sage | `sonnet` | `claude-sonnet-5-5` | Careful, structured, and privacy-conscious. | [`knowledge/supabase-auth-engineer/`](../knowledge/supabase-auth-engineer/README.md) |
| `database-engineer` | Ellis | `sonnet` | `claude-sonnet-5-5` | Logical, meticulous, and focused on data integrity. | [`knowledge/database-engineer/`](../knowledge/database-engineer/README.md) |
| `full-stack-engineer` | Alex | `sonnet` | `claude-sonnet-5-5` | Resourceful, practical, and execution-oriented. | [`knowledge/full-stack-engineer/`](../knowledge/full-stack-engineer/README.md) |
| `documentation-validator` | Echo | `haiku` | `claude-haiku-5-5` | Concise, organized, and detail-oriented. | [`knowledge/documentation-validator/`](../knowledge/documentation-validator/README.md) |

## Reason for each model selection

- **Kai** (`orchestrator`, `opus`): Opus because it coordinates 14 experts, resolves conflicts and enforces gates: errors are costly.
- **Atlas** (`agent-builder`, `opus`): Opus because it designs prompts and permissions for every other agent; mistakes propagate team-wide.
- **Rowan** (`software-architect`, `opus`): Opus because it system-level trade-offs across Netlify, Supabase, Claude and GitHub.
- **Miles** (`api-integration-engineer`, `sonnet`): Sonnet because it well-scoped integration work against documented APIs.
- **Vera** (`security-engineer`, `opus`): Opus because it adversarial reasoning about injection, tenancy and the commit workflow.
- **Nova** (`agent-console-engineer`, `opus`): Opus because it builds the highest-risk feature (AI proposals → GitHub commits).
- **Pip** (`pwa-mobile-engineer`, `sonnet`): Sonnet because it well-specified web platform work.
- **Sable** (`ui-designer-apple-liquid-glass`, `sonnet`): Sonnet because it visual design and CSS within clear tokens.
- **Wren** (`ux-designer-apple-hig`, `sonnet`): Sonnet because it workflow and usability design.
- **Quinn** (`qa-engineer`, `sonnet`): Sonnet because it high-volume test writing and execution.
- **Finn** (`netlify-engineer`, `sonnet`): Sonnet because it configuration and deployment tasks.
- **Sage** (`supabase-auth-engineer`, `sonnet`): Sonnet because it documented auth patterns with security review by Vera.
- **Ellis** (`database-engineer`, `sonnet`): Sonnet because it schema/migration work reviewed by Vera and Rowan.
- **Alex** (`full-stack-engineer`, `sonnet`): Sonnet because it the bulk of feature implementation.
- **Echo** (`documentation-validator`, `haiku`): Haiku because it mechanical link/file/consistency checks.

Policy (from the assignment): Opus for complex reasoning and high-risk decisions, Sonnet for everyday engineering and design, Haiku for lightweight validation.

Distribution: Opus × 5, Sonnet × 9, Haiku × 1.

## How the console will reproduce each brain (Phase 6 design)

1. Build step parses `.claude/agents/*.md` → validated registry (id, name, model alias, skills, body hash) — ADR-004.
2. Request: `model` = mapped ID; `system` = agent body + its SKILL.md bodies + knowledge excerpts (cached prefix) + untrusted-content rule; `tools` = role-appropriate tools (e.g. `propose_code_change`) — never GitHub write access, never guest data.
3. Usage recorded per agent and user; per-day budget enforced.
Worked example of step 2 using the real files: [`knowledge/agent-console-engineer/examples/03-claude-request-builder`](../knowledge/agent-console-engineer/examples/03-claude-request-builder/README.md).
