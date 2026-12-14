# Knowledge folder — Atlas (Meta Agent / Agent Builder)

Agent ID: `agent-builder` · Model: `opus` · Agent file: [`.claude/agents/agent-builder.md`](../../.claude/agents/agent-builder.md)

Atlas must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Subagent frontmatter reference](docs/subagent-frontmatter-reference.md)
- [Skills: format and loading](docs/skills-reference.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Validate agent frontmatter](examples/01-validate-agent-frontmatter/README.md) | PASSED |
| [Generate the skills matrix](examples/02-skills-matrix/README.md) | PASSED |

### Related project research

- [`docs/research/claude-code.md`](../../docs/research/claude-code.md)
- [`docs/agent-brains.md`](../../docs/agent-brains.md)
- [`docs/expert-roster.md`](../../docs/expert-roster.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py agent-builder`; recorded output is generated, never hand-edited.
