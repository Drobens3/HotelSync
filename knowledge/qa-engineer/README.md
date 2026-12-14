# Knowledge folder — Quinn (QA Engineer)

Agent ID: `qa-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/qa-engineer.md`](../../.claude/agents/qa-engineer.md)

Quinn must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Playwright configuration, projects and devices](docs/playwright-config-and-devices.md)
- [Network mocking, offline and service workers](docs/playwright-network-offline-sw.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Playwright test runner: offline + mocked API](examples/01-playwright-offline-test/README.md) | PASSED |
| [Mobile layout + axe accessibility smoke test](examples/02-mobile-and-a11y-smoke/README.md) | PASSED |
| [Tax rounding unit tests](examples/03-tax-rounding/README.md) | PASSED |

### Related project research

- [`docs/research/playwright.md`](../../docs/research/playwright.md)
- [`docs/research/owasp-security.md`](../../docs/research/owasp-security.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py qa-engineer`; recorded output is generated, never hand-edited.
