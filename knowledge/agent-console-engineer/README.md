# Knowledge folder — Nova (Agent Console Engineer)

Agent ID: `agent-console-engineer` · Model: `opus` · Agent file: [`.claude/agents/agent-console-engineer.md`](../../.claude/agents/agent-console-engineer.md)

Nova must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Claude Messages API, tools and streaming](docs/claude-messages-and-tools.md)
- [GitHub Git Data API atomic commits](docs/github-atomic-commits.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Mocked approval → atomic commit workflow](examples/01-mocked-atomic-commit/README.md) | PASSED |
| [Structured code-proposal tool schema](examples/02-structured-proposal-schema/README.md) | PASSED |
| [Claude request builder from real agent files](examples/03-claude-request-builder/README.md) | PASSED |

### Related project research

- [`docs/research/claude-api.md`](../../docs/research/claude-api.md)
- [`docs/research/github-rest-api.md`](../../docs/research/github-rest-api.md)
- [`docs/research/claude-code.md`](../../docs/research/claude-code.md)
- [`docs/research/netlify.md`](../../docs/research/netlify.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py agent-console-engineer`; recorded output is generated, never hand-edited.
