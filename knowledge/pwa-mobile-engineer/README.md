# Knowledge folder — Pip (PWA and Mobile Engineer)

Agent ID: `pwa-mobile-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/pwa-mobile-engineer.md`](../../.claude/agents/pwa-mobile-engineer.md)

Pip must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [PWA installability (MDN)](docs/installability.md)
- [Service worker caching safety](docs/service-worker-caching.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Manifest validation](examples/01-manifest-validation/README.md) | PASSED |
| [Service worker offline fallback (Chromium)](examples/02-service-worker-offline/README.md) | PASSED |

### Related project research

- [`docs/research/pwa.md`](../../docs/research/pwa.md)
- [`docs/research/playwright.md`](../../docs/research/playwright.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py pwa-mobile-engineer`; recorded output is generated, never hand-edited.
