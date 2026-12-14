# Knowledge folder — Sable (Apple-Style UI Designer)

Agent ID: `ui-designer-apple-liquid-glass` · Model: `sonnet` · Agent file: [`.claude/agents/ui-designer-apple-liquid-glass.md`](../../.claude/agents/ui-designer-apple-liquid-glass.md)

Sable must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [HIG Materials — Liquid Glass](docs/hig-materials-liquid-glass.md)
- [Brand palette contrast findings (computed)](docs/brand-contrast-findings.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Brand contrast check](examples/01-contrast-check/README.md) | PASSED |
| [Liquid-Glass-inspired CSS tokens](examples/02-glass-tokens/README.md) | design artifact (not executable) |

### Related project research

- [`docs/research/apple-hig.md`](../../docs/research/apple-hig.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py ui-designer-apple-liquid-glass`; recorded output is generated, never hand-edited.
