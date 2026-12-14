# HIG Materials — Liquid Glass

**Official source(s):**
- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.apple.com/design/human-interface-guidelines/color

**Date retrieved:** 2026-12-14  
**Prepared for:** Sable (`ui-designer-apple-liquid-glass`)

## Relevant technical information

- Liquid Glass is a functional layer for controls and navigation that floats above content; 'Don't use Liquid Glass in the content layer.'
- Use sparingly; regular variant for text-heavy components; clear variant only over rich media, possibly with a 35% dimming layer.
- Apply color sparingly on glass; larger elements like sidebars appear more opaque.

## Implementation guidance for HotelSync

- Web: translucent bg + backdrop-filter with opaque fallbacks (see examples/02-glass-tokens).

## Known limitations

- Read via Apple's JSON data endpoint because pages are JS-rendered; web has no native Liquid Glass.
