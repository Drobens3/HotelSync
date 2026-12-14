---
name: financial-data-integrity
description: "Keep HotelSync money correct: integer minor units, append-only folio ledgers, deterministic server-side calculations, idempotent postings, audited adjustments and no card data storage."
---

# Skill: Financial Data Integrity

**Skill name:** `financial-data-integrity`
**Used by:** Quinn (`qa-engineer`), Ellis (`database-engineer`), Alex (`full-stack-engineer`)

## Purpose

Make guest balances and revenue figures exact and auditable.

## When to use it

- Touching folios, charges, payments, refunds, invoices, taxes or revenue metrics.

## Required practices

1. Amounts are `bigint` minor units + ISO currency; never floats.
2. Folio transactions are append-only; corrections are reversing entries, not updates/deletes.
3. Balance = sum of signed transactions, computed server-side (SQL), never by the AI or the browser.
4. Postings carry an idempotency key unique per property.
5. Taxes computed with integer basis points and explicit rounding (half-up) per line.
6. Refunds/adjustments above thresholds require human approval and are audited.

## Implementation guidelines

- Store only payment provider references and card last4/brand.
- Night audit compares ledger totals to payments and flags discrepancies.

## Security considerations

- No raw PAN/CVV anywhere (code, logs, DB, prompts).
- AI agents may draft but never finalize financial adjustments without approval.

## Validation checklist

- [ ] No float money types.
- [ ] Ledger immutable (test UPDATE/DELETE fails).
- [ ] Idempotency tested.
- [ ] Rounding tested.

## Relevant examples

- `knowledge/database-engineer/examples/03-folio-ledger/` (executed).
- `knowledge/qa-engineer/examples/03-tax-rounding/` (executed).
