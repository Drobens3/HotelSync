# Knowledge folder — Wren (Apple-Style UX Designer)

Agent ID: `ux-designer-apple-hig` · Model: `sonnet` · Agent file: [`.claude/agents/ux-designer-apple-hig.md`](../../.claude/agents/ux-designer-apple-hig.md)

Wren must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [HIG navigation: sidebars and tab bars](docs/hig-navigation.md)
- [Buttons, targets and accessibility](docs/hig-buttons-accessibility.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Check-in task flow](examples/01-check-in-flow/README.md) | design artifact (not executable) |
| [Tap target audit (iPhone 13 viewport)](examples/02-tap-target-audit/README.md) | PASSED |

### Related project research

- [`docs/research/apple-hig.md`](../../docs/research/apple-hig.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py ux-designer-apple-hig`; recorded output is generated, never hand-edited.
