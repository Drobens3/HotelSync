# Knowledge folder — Miles (API Integration Engineer)

Agent ID: `api-integration-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/api-integration-engineer.md`](../../.claude/agents/api-integration-engineer.md)

Miles must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Open-Meteo Forecast API](docs/open-meteo-forecast-api.md)
- [Open-Meteo terms, limits and licensing](docs/open-meteo-terms-and-limits.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Live Open-Meteo forecast request (South Florida)](examples/01-live-forecast-request/README.md) | PASSED |
| [Weather client with cache, timeout and validation](examples/02-weather-client-with-cache/README.md) | PASSED |
| [Real Open-Meteo error responses](examples/03-error-handling/README.md) | PASSED |

### Related project research

- [`docs/research/open-meteo.md`](../../docs/research/open-meteo.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py api-integration-engineer`; recorded output is generated, never hand-edited.
