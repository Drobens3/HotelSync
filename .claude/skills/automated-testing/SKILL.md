---
name: automated-testing
description: "Test HotelSync with unit, database, API and Playwright end-to-end tests (desktop, mobile emulation, offline, accessibility), labelling mocked versus live tests and reporting real results."
---

# Skill: Automated Testing

**Skill name:** `automated-testing`
**Used by:** Miles (`api-integration-engineer`), Pip (`pwa-mobile-engineer`), Quinn (`qa-engineer`), Alex (`full-stack-engineer`)

## Purpose

Produce trustworthy evidence that HotelSync works.

## When to use it

- Adding features, fixing bugs, preparing a phase commit.

## Required practices

1. Unit tests for pure logic (Vitest); database tests for constraints/RLS (SQL on local Postgres/Supabase); Playwright for flows.
2. Playwright projects: desktop Chromium, Pixel 7, iPhone 13 (run in Chromium here — WebKit is not installed; label it).
3. Mock external services (`page.route`, mocked fetch) in default runs; put live tests behind an explicit flag and label them LIVE.
4. Use `serviceWorkers: 'block'` for mocked tests; `'allow'` only for PWA tests.
5. Report exact commands and real output; failures are reported, not hidden.

## Implementation guidelines

- Each critical rule gets a negative test (double booking, cross-tenant read, self-promotion, disallowed path, stale approval).
- Keep tests deterministic: fixed dates/time zones.

## Security considerations

- Never use real secrets in tests; use dummy values.
- Never disable tests to get green.

## Validation checklist

- [ ] All suites run.
- [ ] Mocked vs live labelled.
- [ ] Negative tests for security rules.
- [ ] Results recorded in PROGRESS.md.

## Relevant examples

- `knowledge/qa-engineer/examples/01-playwright-offline-test/` (executed).
- `knowledge/qa-engineer/examples/02-mobile-and-a11y-smoke/` (executed).
