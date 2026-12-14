# Apple Human Interface Guidelines & Liquid Glass — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (WebFetch of Apple's official HIG JSON data) for Sable (ui-designer-apple-liquid-glass) and Wren (ux-designer-apple-hig)

## Official sources

The human-readable pages are JavaScript-rendered, so their content was read from Apple's JSON data endpoint on the same host (`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`). All of these returned HTTP 200:

- https://developer.apple.com/design/human-interface-guidelines/
- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.apple.com/design/human-interface-guidelines/accessibility
- https://developer.apple.com/design/human-interface-guidelines/typography
- https://developer.apple.com/design/human-interface-guidelines/layout
- https://developer.apple.com/design/human-interface-guidelines/color
- https://developer.apple.com/design/human-interface-guidelines/sidebars
- https://developer.apple.com/design/human-interface-guidelines/tab-bars
- https://developer.apple.com/design/human-interface-guidelines/buttons
- https://developer.apple.com/design/human-interface-guidelines/designing-for-ios

**Note:** the HIG targets Apple platforms. Applying it to a web dashboard is our interpretation.

## Relevant findings

### Liquid Glass and materials (materials, color)

- "Liquid Glass forms a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer."
- "Don't use Liquid Glass in the content layer." App backgrounds and other content use standard materials.
- "Use Liquid Glass effects sparingly", limited to "the most important functional elements in your app".
- Use the regular variant when background content may hurt legibility or a component carries a lot of text (alerts, sidebars, popovers). "Only use clear Liquid Glass for components that appear over visually rich backgrounds." Over bright content, "consider adding a dark dimming layer of 35% opacity."
- Appearance changes when the user turns on settings that "reduce transparency or increase contrast."
- "Apply color sparingly to the Liquid Glass material." To emphasize a primary action, color the control's background, but do not color the backgrounds of multiple controls.

### Accessibility (accessibility)

- Contrast (WCAG AA): text up to 17 pt needs 4.5:1; 18 pt text and bold text need 3:1. Check both light and dark appearances, and offer a higher-contrast scheme when Increase Contrast is on.
- "Ideally, give people the option to enlarge text by at least 200 percent."
- iOS default/minimum text size is 17 pt / 11 pt. Control size: iOS default 44×44 pt, minimum 28×28 pt.
- Spacing: "about 12 points of padding around elements that include a bezel… about 24 points" for elements without one.
- Reduce Motion: reduce automatic and repetitive animations. Replace axis transitions with fades, and avoid animating into or out of blurs.
- "Convey information with more than color alone." "Let people use the keyboard alone to navigate and interact with your app." "Minimize use of time-boxed interface elements."

### Typography (typography)

- "In general, avoid light font weights" (Ultralight, Thin, Light). Prefer Regular through Bold.
- Layouts must adapt to every font size. Minimize truncation as text grows, stack content at large sizes, and keep the information hierarchy consistent.

### Layout and navigation (layout, sidebars, tab-bars, designing-for-ios)

- "Differentiate controls from content." "Order content by relative importance." Base layout on size classes, not device type, and expect table rows to grow vertically.
- Sidebars: "show no more than two levels of hierarchy", group with disclosure controls, and "Avoid hiding the sidebar by default." Sidebars need a lot of space; on iOS, "Consider using a tab bar first."
- Tab bars: "Use a tab bar to support navigation, not to provide actions." Keep it visible, avoid overflow tabs, use single-word labels, and "aim for a default list of five or fewer." Don't disable or hide tab buttons. "Reserve badges for critical information."
- iOS: limit the number of on-screen controls, and adapt to Dark Mode and Dynamic Type.

### Buttons and color (buttons, color)

- "a button needs a hit region of at least 44x44 pt." Keep prominent buttons to one or two per view, and use style, not size, to mark the preferred choice. "Don't assign the primary role to a button that performs a destructive action." Always include a pressed state.
- Colors must work in light, dark, and increased-contrast modes. Never rely on color alone, and never use the same color to mean different things.

## Technical limitations

- Web browsers have no native Liquid Glass. The nearest approximation is `backdrop-filter: blur()` with translucent backgrounds. This costs GPU time on low-end phones and must have an opaque fallback (`@supports not (backdrop-filter: blur(1px))` and `prefers-reduced-transparency`).
- Part of the typography JSON was not read (truncated).

## Architecture implications for HotelSync

- Glass is applied **only** to navigation chrome: the top bar, the mobile tab bar, the sidebar, and popovers or dialogs. Data tables, charts, folios, and forms stay on opaque surfaces for legibility.
- Mobile navigation is a bottom tab bar with up to five single-word destinations (Dashboard, Front Desk, Rooms, Agents, More). Desktop uses a sidebar with two levels at most.
- Touch targets are at least 44×44 CSS px. Honor `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast`.

## Recommended implementation

- Design tokens: a `--glass-bg` with an opaque fallback, the brand palette (#0F172A, #2563EB, #14B8A6, #F8FAFC, #020617), a minimum text size of 14 px (body 16 px), and no font weights below 400.
- A `glass` utility class for navigation chrome only, plus a lint/review checklist item: "No glass in the content layer."
- Axe accessibility scans run in Playwright on every page (see `playwright.md`).

## Open questions and decisions

- **Open:** whether the brand royal blue (#2563EB) on navy reaches 4.5:1 for small text in dark mode. Sable must verify it before Phase 3 UI work.

## Research blockers

- The Dark Mode, Toolbars, and Split Views pages were not fetched. Part of the typography content was truncated.
