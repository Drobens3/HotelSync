# Brand palette contrast findings (computed)

**Official source(s):**
- https://developer.apple.com/design/human-interface-guidelines/accessibility

**Date retrieved:** 2026-12-14  
**Prepared for:** Sable (`ui-designer-apple-liquid-glass`)

## Relevant technical information

- HIG/WCAG AA: 4.5:1 for text up to 17 pt, 3:1 for larger/bold text.
- Computed 2026-12-14 (examples/01-contrast-check): teal #14B8A6 on #F8FAFC = 2.38:1 (fails text); royal blue #2563EB on #020617 = 3.90:1 (fails small text).

## Implementation guidance for HotelSync

- Use teal #0F766E for text on light backgrounds (5.23:1) and blue #60A5FA for links/text in dark mode (7.93:1); keep #14B8A6/#2563EB for fills and large elements.

## Known limitations

- Contrast over glass depends on what is behind it; test worst-case backgrounds.
