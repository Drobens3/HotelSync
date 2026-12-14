# Knowledge folder — Alex (Full-Stack Engineer)

Agent ID: `full-stack-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/full-stack-engineer.md`](../../.claude/agents/full-stack-engineer.md)

Alex must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Hotel workflow rules used in HotelSync](docs/hotel-workflows.md)
- [Frontend build on Netlify (Vite SPA)](docs/frontend-on-netlify.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Reservation state machine](examples/01-reservation-state-machine/README.md) | PASSED |
| [Availability search](examples/02-availability-search/README.md) | PASSED |

### Related project research

- [`docs/research/00-existing-repository-review.md`](../../docs/research/00-existing-repository-review.md)
- [`docs/research/netlify.md`](../../docs/research/netlify.md)
- [`docs/research/supabase.md`](../../docs/research/supabase.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py full-stack-engineer`; recorded output is generated, never hand-edited.
