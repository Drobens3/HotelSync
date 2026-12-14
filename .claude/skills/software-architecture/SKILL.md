---
name: software-architecture
description: "Design and document HotelSync's architecture on Netlify + Supabase + Claude API + GitHub: boundaries, data flow, folder structure, risks and ADRs."
---

# Skill: Software Architecture

**Skill name:** `software-architecture`
**Used by:** Rowan (`software-architect`)

## Purpose

Keep HotelSync deployable on Netlify's Free plan, secure by construction and extensible toward a commercial SaaS.

## When to use it

- Introducing a new component, integration or data flow.
- Evaluating a technology choice.
- Writing `docs/ARCHITECTURE.md` or an ADR.

## Required practices

1. Browser: React SPA + service worker (static shell only). Server: TypeScript Netlify Functions. Data/Auth: Supabase. External: Open-Meteo, Claude API, GitHub API. Deploy: GitHub → Netlify.
2. Secrets (Anthropic, GitHub) exist only in Functions; the browser holds only the Supabase URL and publishable key.
3. Authorization is enforced twice: RLS in the database and explicit checks in Functions.
4. Design for Function limits: 60 s synchronous, 15 min background, 6 MB buffered payload (`docs/research/netlify.md`).
5. Every significant decision becomes an ADR (context, decision, consequences, status).

## Implementation guidelines

- Folder layout: `src/` (features, components, pages, services, hooks, types, styles, agents/hotel-operations), `netlify/functions/`, `supabase/migrations/`, `public/`, `tests/`, `scripts/`.
- Keep pure business logic in `src/domain/` modules usable by both Functions and tests.
- Draw diagrams in Mermaid so they render on GitHub and are diffable.

## Security considerations

- No component may bypass the Function layer to use privileged keys.
- Identify trust boundaries in every diagram (browser ↔ Functions ↔ Supabase ↔ third parties).

## Validation checklist

- [ ] Diagram updated.
- [ ] Risks + mitigations listed.
- [ ] ADR written.
- [ ] Free-plan impact assessed.

## Relevant examples

- `knowledge/software-architect/examples/01-architecture-diagram/` (Mermaid).
- `knowledge/software-architect/examples/02-function-budget/` — timeout/payload budget calculation (executed).
