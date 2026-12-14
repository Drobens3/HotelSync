# Knowledge folder — Finn (Netlify Engineer)

Agent ID: `netlify-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/netlify-engineer.md`](../../.claude/agents/netlify-engineer.md)

Finn must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Netlify Functions syntax and limits](docs/netlify-functions.md)
- [netlify.toml, environment variables and deploys](docs/netlify-config-env-deploys.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Netlify Function handler (modern syntax)](examples/01-function-handler/README.md) | PASSED |
| [netlify.toml validation](examples/02-netlify-toml-validation/README.md) | PASSED |

### Related project research

- [`docs/research/netlify.md`](../../docs/research/netlify.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py netlify-engineer`; recorded output is generated, never hand-edited.
