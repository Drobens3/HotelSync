#!/usr/bin/env python3
"""WCAG 2.x contrast ratios for HotelSync brand color pairings (formula from WCAG relative luminance)."""
def lum(hexc):
    r, g, b = (int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True); return (la + 0.05) / (lb + 0.05)
PAIRS = [
    ("navy text on light bg", "#0F172A", "#F8FAFC"),
    ("royal blue text on light bg", "#2563EB", "#F8FAFC"),
    ("white text on royal blue button", "#FFFFFF", "#2563EB"),
    ("teal text on light bg", "#14B8A6", "#F8FAFC"),
    ("teal-700 text on light bg (candidate fix)", "#0F766E", "#F8FAFC"),
    ("light text on dark bg", "#F8FAFC", "#020617"),
    ("royal blue text on dark bg", "#2563EB", "#020617"),
    ("blue-400 text on dark bg (candidate fix)", "#60A5FA", "#020617"),
    ("teal text on dark bg", "#14B8A6", "#020617"),
    ("white text on navy sidebar", "#FFFFFF", "#0F172A"),
]
print(f"{'pair':44} {'ratio':>6}  small(4.5)  large/UI(3.0)")
for name, fg, bg in PAIRS:
    r = ratio(fg, bg)
    print(f"{name:44} {r:6.2f}  {'PASS' if r >= 4.5 else 'FAIL':10}  {'PASS' if r >= 3 else 'FAIL'}")
