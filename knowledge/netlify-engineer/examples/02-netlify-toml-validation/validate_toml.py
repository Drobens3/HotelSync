#!/usr/bin/env python3
"""Validate a netlify.toml against HotelSync deployment rules."""
import re, sys, tomllib
path = sys.argv[1] if len(sys.argv) > 1 else "netlify.example.toml"
cfg = tomllib.load(open(path, "rb"))
errors, ok = [], []
def check(cond, msg): (ok if cond else errors).append(msg)
b = cfg.get("build", {})
check(bool(b.get("command")), "build.command set")
check(bool(b.get("publish")), "build.publish set")
check(cfg.get("functions", {}).get("directory") == "netlify/functions", "functions.directory = netlify/functions")
redirects = cfg.get("redirects", [])
spa = [i for i, r in enumerate(redirects) if r.get("from") == "/*"]
check(not spa or spa[-1] == len(redirects) - 1, "SPA fallback is the last redirect")
hdr = {h["for"]: h.get("values", {}) for h in cfg.get("headers", [])}
root = hdr.get("/*", {})
for h in ["X-Content-Type-Options", "Referrer-Policy", "Strict-Transport-Security"]:
    check(h in root, f"security header {h}")
check(hdr.get("/sw.js", {}).get("Cache-Control") == "no-cache", "service worker not long-cached")
raw = open(path).read()
check(not re.search(r"(?i)(api[_-]?key|token|secret)\s*=", raw), "no secrets in netlify.toml (env vars set in Netlify UI)")
for m in ok: print("OK  ", m)
for m in errors: print("FAIL", m)
print(f"{len(ok)} passed, {len(errors)} failed"); sys.exit(1 if errors else 0)
