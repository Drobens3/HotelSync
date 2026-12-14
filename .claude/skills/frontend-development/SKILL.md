---
name: frontend-development
description: "Build HotelSync React + TypeScript frontend features with Tailwind, accessible components, real data, loading/empty/error states and no nonfunctional controls."
---

# Skill: Frontend Development

**Skill name:** `frontend-development`
**Used by:** Nova (`agent-console-engineer`), Pip (`pwa-mobile-engineer`), Sable (`ui-designer-apple-liquid-glass`), Wren (`ux-designer-apple-hig`), Alex (`full-stack-engineer`)

## Purpose

Deliver a consistent, honest and maintainable UI.

## When to use it

- Creating or changing pages, components, hooks or styles.

## Required practices

1. TypeScript strict; components small and typed; shared UI in `src/components/ui`.
2. Data via typed service functions calling Netlify Functions with the Supabase access token.
3. Every data view has loading, empty and error states.
4. Unbuilt features are hidden or labelled 'Planned' — never a dead button.
5. Reuse prototype components from `frontend/src/components` where suitable.

## Implementation guidelines

- Tailwind tokens from the design system; Lucide icons; Recharts with the validated palette.
- Route-level code splitting for large pages.

## Security considerations

- No secrets in client code or `VITE_*` variables except public Supabase URL/publishable key.
- Never trust client-side role checks for authorization (UI hiding only).

## Validation checklist

- [ ] Typecheck + lint pass.
- [ ] States implemented.
- [ ] No dead controls.
- [ ] Responsive at 375px.

## Relevant examples

- `knowledge/full-stack-engineer/examples/02-availability-search/` (executed).
- Prototype dashboard: `frontend/src/app/app/page.tsx`.
