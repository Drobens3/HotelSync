---
name: accessibility
description: "Make HotelSync accessible: WCAG 2.2 AA contrast, keyboard navigation, focus management, semantic HTML, ARIA where needed, reduced motion and automated axe checks."
---

# Skill: Accessibility

**Skill name:** `accessibility`
**Used by:** Pip (`pwa-mobile-engineer`), Sable (`ui-designer-apple-liquid-glass`), Wren (`ux-designer-apple-hig`), Quinn (`qa-engineer`)

## Purpose

Ensure every hotel employee can use HotelSync.

## When to use it

- Building or reviewing any UI.
- Writing UI tests.

## Required practices

1. Text contrast ≥ 4.5:1 (≥ 3:1 for large/bold text and UI components).
2. All functionality keyboard-operable with visible focus; dialogs trap and restore focus.
3. Semantic elements first (`button`, `nav`, `main`, `table` with headers); labels for every input; errors linked with `aria-describedby`.
4. Charts have a table alternative and non-color encodings.
5. Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.

## Implementation guidelines

- Run `@axe-core/playwright` on key pages (WCAG 2 A/AA tags).
- Test at 200% zoom and 320px width.

## Security considerations

- Accessible error messages must not leak sensitive data (e.g. whether an email exists).

## Validation checklist

- [ ] axe: no serious/critical violations.
- [ ] Keyboard path through main workflow.
- [ ] Contrast verified in both themes.

## Relevant examples

- `knowledge/ui-designer-apple-liquid-glass/examples/01-contrast-check/` (executed).
- `knowledge/qa-engineer/examples/02-mobile-and-a11y-smoke/` (executed).
