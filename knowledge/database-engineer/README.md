# Knowledge folder — Ellis (Database Engineer)

Agent ID: `database-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/database-engineer.md`](../../.claude/agents/database-engineer.md)

Ellis must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Row Level Security patterns (Supabase)](docs/rls-patterns.md)
- [Exclusion constraints and ledgers (PostgreSQL)](docs/constraints-and-ledgers.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Double-booking prevention](examples/01-double-booking-exclusion/README.md) | PASSED |
| [RLS tenant isolation](examples/02-rls-tenant-isolation/README.md) | PASSED |
| [Append-only folio ledger](examples/03-folio-ledger/README.md) | PASSED |

### Related project research

- [`docs/research/supabase.md`](../../docs/research/supabase.md)
- [`docs/research/00-existing-repository-review.md`](../../docs/research/00-existing-repository-review.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py database-engineer`; recorded output is generated, never hand-edited.
