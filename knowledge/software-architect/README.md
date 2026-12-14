# Knowledge folder — Rowan (Software Architect)

Agent ID: `software-architect` · Model: `opus` · Agent file: [`.claude/agents/software-architect.md`](../../.claude/agents/software-architect.md)

Rowan must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Netlify Functions limits and execution model](docs/netlify-functions-limits.md)
- [Supabase architecture facts](docs/supabase-architecture.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Architecture diagram (Mermaid)](examples/01-architecture-diagram/README.md) | design artifact (not executable) |
| [Netlify function budget](examples/02-function-budget/README.md) | PASSED |

### Related project research

- [`docs/research/00-existing-repository-review.md`](../../docs/research/00-existing-repository-review.md)
- [`docs/research/netlify.md`](../../docs/research/netlify.md)
- [`docs/research/supabase.md`](../../docs/research/supabase.md)
- [`docs/DECISIONS.md`](../../docs/DECISIONS.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py software-architect`; recorded output is generated, never hand-edited.
