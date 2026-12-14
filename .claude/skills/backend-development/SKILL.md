---
name: backend-development
description: "Build HotelSync TypeScript Netlify Functions: auth guard, schema validation, tenant checks, transactional workflows, rate limits, consistent errors and audit logging."
---

# Skill: Backend Development

**Skill name:** `backend-development`
**Used by:** Miles (`api-integration-engineer`), Nova (`agent-console-engineer`), Finn (`netlify-engineer`), Alex (`full-stack-engineer`)

## Purpose

Provide one secure, validated server layer used by the UI and by AI agents.

## When to use it

- Creating or changing anything in `netlify/functions/`.

## Required practices

1. Modern syntax: `export default async (req: Request, context: Context) => Response` with `export const config = { path: '/api/...' }` (see `docs/research/netlify.md`).
2. Every handler: authenticate → load DB role/membership → authorize → validate input (schema) → execute → audit → respond.
3. Keep handlers thin; business logic in pure, unit-tested modules.
4. Consistent JSON errors `{ error: { code, message } }` with correct status codes.
5. Stay within 60 s; move long work to background functions.

## Implementation guidelines

- Use the user's access token with the Supabase client so RLS applies.
- Rate-limit with a Postgres counter table.

## Security considerations

- Secrets read from `process.env` / `Netlify.env` only on the server.
- No stack traces or secrets in responses.

## Validation checklist

- [ ] Auth + authz + validation present.
- [ ] Unit tests for logic.
- [ ] Errors consistent.
- [ ] Audit entry for mutations.

## Relevant examples

- `knowledge/netlify-engineer/examples/01-function-handler/` (executed locally with Node).
- `knowledge/full-stack-engineer/examples/01-reservation-state-machine/` (executed).
