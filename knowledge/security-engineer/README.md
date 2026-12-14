# Knowledge folder — Vera (Security Engineer)

Agent ID: `security-engineer` · Model: `opus` · Agent file: [`.claude/agents/security-engineer.md`](../../.claude/agents/security-engineer.md)

Vera must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [OWASP LLM Top 10 (2025) and AI agent controls](docs/owasp-llm-agent-risks.md)
- [Secret handling for HotelSync](docs/secrets-and-tokens.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Prompt-injection tool guard](examples/01-prompt-injection-tool-guard/README.md) | PASSED |
| [Pre-commit secret scan](examples/02-secret-scan/README.md) | PASSED |
| [Proposal path allow-list](examples/03-path-allowlist/README.md) | PASSED |

### Related project research

- [`docs/research/owasp-security.md`](../../docs/research/owasp-security.md)
- [`docs/research/supabase.md`](../../docs/research/supabase.md)
- [`docs/research/github-rest-api.md`](../../docs/research/github-rest-api.md)
- [`docs/research/claude-api.md`](../../docs/research/claude-api.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py security-engineer`; recorded output is generated, never hand-edited.
