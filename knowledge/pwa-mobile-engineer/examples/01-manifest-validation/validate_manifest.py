#!/usr/bin/env python3
"""Check a web app manifest against the installability criteria in docs/research/pwa.md."""
import json, re, sys
m = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "manifest.webmanifest"))
res = []
def check(c, msg): res.append((bool(c), msg))
check(m.get("name") or m.get("short_name"), "name or short_name present")
check(len(m.get("short_name", "")) <= 12, "short_name fits home screen (<= 12 chars)")
sizes = {s for i in m.get("icons", []) for s in i.get("sizes", "").split()}
check({"192x192", "512x512"} <= sizes, "icons include 192x192 and 512x512")
check(any("maskable" in i.get("purpose", "") for i in m.get("icons", [])), "maskable icon present (Android adaptive icons)")
check(m.get("start_url"), "start_url present")
check(m.get("display") in ("standalone", "fullscreen", "minimal-ui") or m.get("display_override"), "display is standalone/fullscreen/minimal-ui")
check(m.get("prefer_related_applications") in (None, False), "prefer_related_applications absent/false")
check(m.get("id"), "id present (recommended)")
for k in ("theme_color", "background_color"):
    check(re.fullmatch(r"#[0-9A-Fa-f]{6}", m.get(k, "")), f"{k} is a hex color")
for ok, msg in res: print("OK  " if ok else "FAIL", msg)
fails = sum(not ok for ok, _ in res); print(f"{len(res) - fails} passed, {fails} failed"); sys.exit(1 if fails else 0)
