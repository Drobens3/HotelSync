# Knowledge folder — Echo (Documentation and Link Validation Agent)

Agent ID: `documentation-validator` · Model: `haiku` · Agent file: [`.claude/agents/documentation-validator.md`](../../.claude/agents/documentation-validator.md)

Echo must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Documentation requirements (assignment)](docs/documentation-requirements.md)
- [Link validation approach](docs/link-validation.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Internal link check](examples/01-link-check/README.md) | PASSED |
| [Required files check](examples/02-required-files/README.md) | PASSED |

### Related project research

- [`docs/README.md`](../../docs/README.md)
- [`docs/ASSIGNMENT_CHECKLIST.md`](../../docs/ASSIGNMENT_CHECKLIST.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py documentation-validator`; recorded output is generated, never hand-edited.
