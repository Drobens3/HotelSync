# Example: Append-only folio ledger

**Agent:** Ellis (`database-engineer`)  
**Purpose:** Integer minor units, idempotent postings, no UPDATE/DELETE, reversing entries, DB-computed balance.

**Files:** `example.sql`, `expected.json`, `run.sh`

## How it was executed

- Command: `su postgres -c "bash run.sh"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`) (or `python3 scripts/run_knowledge_examples.py database-engineer`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `duplicate key value violates unique constraint`
- `permission denied for table folio_transactions`
- `10668 | $106.68`

## Actual output

Recorded automatically at **2026-12-14 13:16 UTC** (exit code 0):

```text
psql:example.sql:5: NOTICE:  role "postgres" has already been granted membership in role "hs_app" by role "postgres"
psql:example.sql:6: NOTICE:  schema "ex_folio" does not exist, skipping
--- Post room charge $189.00 + 12% tax (basis points 1200, half-up) + payment $100
--- Retry the same payment (expect ERROR: duplicate key ... idempotency)
psql:example.sql:30: ERROR:  duplicate key value violates unique constraint "folio_transactions_folio_id_idempotency_key_key"
DETAIL:  Key (folio_id, idempotency_key)=(1, pay-abc) already exists.
--- Try to edit history (expect ERROR: permission denied)
psql:example.sql:32: ERROR:  permission denied for table folio_transactions
--- Try to delete history (expect ERROR: permission denied)
psql:example.sql:34: ERROR:  permission denied for table folio_transactions
--- Correction is a reversing entry instead
--- Balance computed by the database (expect 18900 + 2268 - 10000 - 500 = 10668 cents)
 folio_id | balance_minor | balance 
----------+---------------+---------
        1 |         10668 | $106.68
(1 row)

psql:example.sql:41: NOTICE:  drop cascades to table folio_transactions
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Single folio, USD only.
