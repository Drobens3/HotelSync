#!/usr/bin/env python3
"""Assert HotelSync's netlify.toml security headers and routing (offline check).

`vite preview` does not apply netlify.toml headers, so the e2e suites cannot see them.
This parses the real file (tomllib) and asserts the CSP and related rules.
Usage: python3 scripts/check_netlify_toml.py [netlify.toml]
"""
import html
import os
import re
import sys
import tomllib

path = sys.argv[1] if len(sys.argv) > 1 else "netlify.toml"
raw = open(path, encoding="utf-8").read()
cfg = tomllib.loads(raw)
ok, bad = [], []


def check(cond, msg):
    (ok if cond else bad).append(msg)


headers = {h["for"]: h.get("values", {}) for h in cfg.get("headers", [])}
root = headers.get("/*", {})
csp_raw = root.get("Content-Security-Policy", "")
check(bool(csp_raw), "CSP present on /*")
csp = {}
for part in filter(None, (p.strip() for p in csp_raw.split(";"))):
    name, *vals = part.split()
    csp[name] = vals


def src(d):
    return csp.get(d, [])


check("'unsafe-inline'" not in csp_raw and "'unsafe-eval'" not in csp_raw, "no 'unsafe-inline' / 'unsafe-eval' anywhere in CSP")
check(src("default-src") == ["'self'"], "default-src 'self'")
check(src("script-src") == ["'self'"], "script-src 'self' only")
check(src("style-src") == ["'self'"], "style-src 'self' only")
check(src("img-src") == ["'self'"], "img-src 'self' only (no https: / data: wildcard)")
check(all(v not in ("*", "https:", "http:") for d in csp.values() for v in d), "no scheme/host wildcard (*, https:, http:) in any directive")
check(src("frame-ancestors") == ["'none'"], "frame-ancestors 'none'")
check(src("object-src") == ["'none'"], "object-src 'none'")
check(src("base-uri") == ["'self'"], "base-uri 'self'")
check(src("form-action") == ["'self'"], "form-action 'self'")
check(src("worker-src") == ["'self'"] and src("manifest-src") == ["'self'"], "worker-src / manifest-src 'self'")
conn = src("connect-src")
check(conn[:1] == ["'self'"] and all(v == "'self'" or re.fullmatch(r"https://[a-z0-9*.-]+\.supabase\.co", v) for v in conn), "connect-src: 'self' + Supabase https only")
check(all(not v.startswith("ws") for v in conn), "connect-src has no websocket entries (no realtime use)")
check(not any("open-meteo" in v for v in conn), "connect-src has no Open-Meteo (weather is server-side)")
check(re.search(r"max-age=(\d+)", root.get("Strict-Transport-Security", "")) is not None and int(re.search(r"max-age=(\d+)", root.get("Strict-Transport-Security", "max-age=0")).group(1)) >= 31536000, "HSTS max-age >= 1 year")
check(root.get("X-Content-Type-Options") == "nosniff", "X-Content-Type-Options nosniff")
check(root.get("X-Frame-Options") == "DENY", "X-Frame-Options DENY")
check(bool(root.get("Referrer-Policy")), "Referrer-Policy set")
check(bool(root.get("Permissions-Policy")), "Permissions-Policy set")
check(headers.get("/sw.js", {}).get("Cache-Control") == "no-cache", "/sw.js no-cache")
check(headers.get("/index.html", {}).get("Cache-Control") == "no-cache", "/index.html no-cache")
check(headers.get("/manifest.webmanifest", {}).get("Content-Type") == "application/manifest+json", "manifest content type")
check("immutable" in headers.get("/assets/*", {}).get("Cache-Control", ""), "/assets/* immutable")
redirects = cfg.get("redirects", [])
check(bool(redirects) and redirects[-1].get("from") == "/*" and redirects[-1].get("to") == "/index.html" and redirects[-1].get("status") == 200, "SPA fallback is the last redirect")
check(cfg.get("functions", {}).get("directory") == "netlify/functions", "functions.directory")
check(not re.search(r"(?im)^\s*[^#\n]*(api[_-]?key|token|secret|service_role)[^#\n]*=", raw), "no secret-like keys in netlify.toml")
# Netlify deploys every file in the functions directory as a function: only *.mts entry points belong there.
fn_dir = os.path.join(os.path.dirname(os.path.abspath(path)), "netlify", "functions")
if os.path.isdir(fn_dir):
    extra = sorted(f for f in os.listdir(fn_dir) if not f.endswith(".mts") or ".test." in f or ".spec." in f)
    check(not extra, "netlify/functions holds only *.mts function entry points" + (f" (found: {', '.join(extra)})" if extra else ""))

# Built document: the Vite plugin (build/supabaseCsp.ts) must have pinned connect-src to ONE project
# origin via <meta http-equiv="Content-Security-Policy"> (Vera F3). Skipped when dist/ is absent.
# The check is skipped, not failed, because `python3 scripts/check_netlify_toml.py` runs before builds in CI;
# run it again after `npm run build` (docs/DEPLOYMENT.md). Set REQUIRE_DIST_CSP=1 to make absence a failure.
dist_index = os.path.join(os.path.dirname(os.path.abspath(path)), "dist", "index.html")
if os.path.exists(dist_index):
    page = open(dist_index, encoding="utf-8").read()
    metas = [html.unescape(m) for m in re.findall(r'<meta[^>]*http-equiv="Content-Security-Policy"[^>]*content="([^"]*)"', page)]
    check(len(metas) == 1, "dist/index.html has exactly one CSP <meta> (Supabase pin)")
    pin = metas[0] if metas else ""
    m = re.fullmatch(r"connect-src 'self' (https://[a-z0-9]{10,40}\.supabase\.co|http://(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?)", pin)
    check(m is not None, "dist/index.html CSP meta pins connect-src to one exact origin (no wildcard)")
    check("*" not in pin, "dist/index.html CSP meta has no wildcard")
elif os.environ.get("REQUIRE_DIST_CSP") == "1":
    check(False, "dist/index.html missing (REQUIRE_DIST_CSP=1)")
else:
    print("SKIP dist/index.html not built; Supabase CSP pin not checked (run npm run build, then re-run)")

for m in ok:
    print("OK  ", m)
for m in bad:
    print("FAIL", m)
print(f"{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
