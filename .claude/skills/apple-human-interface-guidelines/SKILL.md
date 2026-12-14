---
name: apple-human-interface-guidelines
description: "Apply Apple Human Interface Guidelines to HotelSync web UX: navigation structure, hierarchy, hit targets, typography, color use, destructive actions and adaptivity."
---

# Skill: Apple Human Interface Guidelines

**Skill name:** `apple-human-interface-guidelines`
**Used by:** Sable (`ui-designer-apple-liquid-glass`), Wren (`ux-designer-apple-hig`)

## Purpose

Make HotelSync simple and familiar for hotel staff on desktop and mobile.

## When to use it

- Designing navigation, workflows, forms, buttons and dialogs.
- Reviewing usability.

## Required practices

1. Sidebar ≤ two hierarchy levels; don't hide it by default on desktop. Mobile: bottom tab bar, ≤5 single-word items, navigation only (no actions).
2. Hit targets ≥ 44×44 pt (CSS px on web).
3. One or two prominent buttons per view; never give a destructive action the primary style; confirm destructive actions.
4. Order content by importance; differentiate controls from content.
5. Never convey meaning by color alone; support Dark Mode and larger text without truncation.

## Implementation guidelines

- Front desk screens prioritize today's arrivals/departures and room readiness.
- Prefer progressive disclosure over dense forms.

## Security considerations

- Confirmation dialogs name the exact target (guest, room, amount) to prevent mistakes.

## Validation checklist

- [ ] Targets ≥44px.
- [ ] Destructive actions confirmed and not primary.
- [ ] Nav depth ≤2.
- [ ] Works at 200% zoom.

## Relevant examples

- `knowledge/ux-designer-apple-hig/examples/01-check-in-flow/`.
- `knowledge/ux-designer-apple-hig/examples/02-tap-target-audit/` (executed with Playwright).
