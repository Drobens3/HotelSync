---
name: apple-liquid-glass-ui
description: "Apply Apple-inspired Liquid Glass styling to HotelSync navigation chrome only, with legible fallbacks, brand tokens, light/dark modes and reduced-transparency support."
---

# Skill: Apple Liquid Glass Ui

**Skill name:** `apple-liquid-glass-ui`
**Used by:** Sable (`ui-designer-apple-liquid-glass`)

## Purpose

Give HotelSync a refined, premium look without sacrificing readability.

## When to use it

- Styling the sidebar, top bar, mobile tab bar, popovers, dialogs.
- Defining design tokens or themes.

## Required practices

1. Glass belongs to the functional layer (navigation/controls), never the content layer (tables, charts, folios, forms) — HIG Materials.
2. Use the regular (frosted) variant for text-heavy chrome; add a dimming layer over busy backgrounds.
3. Web implementation: translucent background + `backdrop-filter: blur(...) saturate(...)` with an opaque fallback under `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)`.
4. Apply color sparingly on glass; emphasize one primary action.
5. Brand tokens: navy #0F172A, royal blue #2563EB, teal #14B8A6, light #F8FAFC, dark #020617; Inter/Geist; weights ≥ 400.

## Implementation guidelines

- Subtle borders (1px, low-alpha white/black) and soft shadows define glass edges.
- Keep motion subtle; respect `prefers-reduced-motion`.

## Security considerations

- Visual treatments must never hide security-relevant states (e.g. 'simulated', 'offline', 'pending approval' badges).

## Validation checklist

- [ ] No glass in content layer.
- [ ] Contrast ≥ 4.5:1 for small text on glass (worst-case background).
- [ ] Fallbacks tested.
- [ ] Dark mode checked.

## Relevant examples

- `knowledge/ui-designer-apple-liquid-glass/examples/01-contrast-check/` (executed).
- `knowledge/ui-designer-apple-liquid-glass/examples/02-glass-tokens/` CSS tokens with fallbacks.
