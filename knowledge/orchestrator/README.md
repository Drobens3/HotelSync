# Knowledge folder — Kai (Development Orchestrator)

Agent ID: `orchestrator` · Model: `opus` · Agent file: [`.claude/agents/orchestrator.md`](../../.claude/agents/orchestrator.md)

Kai must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Claude Code subagents: invocation, parallelism and nesting](docs/claude-code-subagents.md)
- [Phase gates, reviews and evidence (assignment rules)](docs/phase-gates-and-reporting.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Wave planner](examples/01-wave-planner/README.md) | PASSED |
| [Phase report template](examples/02-phase-report-template/README.md) | design artifact (not executable) |

### Related project research

- [`docs/research/claude-code.md`](../../docs/research/claude-code.md)
- [`docs/expert-roster.md`](../../docs/expert-roster.md)
- [`docs/agent-skills-matrix.md`](../../docs/agent-skills-matrix.md)
- [`docs/ASSIGNMENT_CHECKLIST.md`](../../docs/ASSIGNMENT_CHECKLIST.md)
- [`docs/PROGRESS.md`](../../docs/PROGRESS.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py orchestrator`; recorded output is generated, never hand-edited.
