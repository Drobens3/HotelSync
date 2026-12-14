#!/usr/bin/env node
// HotelSync post-deploy smoke check. READ-ONLY: GET requests only, no AI calls, no auth tokens.
//
//   node scripts/verify_deploy.mjs https://<site>.netlify.app
//   node scripts/verify_deploy.mjs http://127.0.0.1:4173 --local     (against `vite preview`)
//
// Options: --local   target is a local static server: HTTPS/HSTS, netlify.toml headers and /api/*
//                    checks are reported N/A instead of failing (vite preview applies none of them)
//          --dist <dir>   built bundle to scan for secrets (default: dist)
//          --toml <file>  netlify.toml to compare headers with (default: netlify.toml)
// Exit code 0 = no FAIL (N/A and WARN do not fail). 1 = at least one FAIL. 2 = usage error.
//
// Not verified by this script: Netlify deploy state (check the dashboard/API: state "ready"),
// Supabase hosted settings, Google sign-in, an authenticated /api/me. See docs/DEPLOYMENT.md.

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--dist", "--toml"].includes(args[i - 1])));
const rawUrl = positional[0];
if (!rawUrl) {
  console.error("usage: node scripts/verify_deploy.mjs <https://site.netlify.app> [--local] [--dist dist] [--toml netlify.toml]");
  process.exit(2);
}
let base;
try {
  base = new URL(rawUrl);
} catch {
  console.error("invalid URL");
  process.exit(2);
}
const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(base.hostname);
const LOCAL = flag("--local") || isLocalHost;
const distDir = opt("--dist", "dist");
const tomlPath = opt("--toml", "netlify.toml");

const results = [];
const rec = (status, name, detail = "") => {
  results.push({ status, name, detail });
  console.log(`${status.padEnd(4)} ${name}${detail ? ` - ${detail}` : ""}`);
};
const pass = (n, d) => rec("PASS", n, d);
const fail = (n, d) => rec("FAIL", n, d);
const na = (n, d) => rec("N/A", n, d);
const warn = (n, d) => rec("WARN", n, d);
const check = (cond, n, d) => (cond ? pass(n) : fail(n, d));

// GET only. Never follows redirects silently (we want to see them).
async function get(path, extra = {}) {
  const url = new URL(path, base);
  try {
    const res = await fetch(url, { method: "GET", redirect: "manual", headers: { "user-agent": "hotelsync-verify-deploy/1", accept: extra.accept ?? "*/*" } });
    const text = await res.text();
    return { res, text, url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), url };
  }
}
const h = (res, n) => res.headers.get(n) ?? "";

// ---- minimal parser for the subset of TOML used by netlify.toml ([[headers]] blocks) ----
function parseHeaders(file) {
  const blocks = [];
  let cur = null;
  let inValues = false;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    if (t === "[[headers]]") { cur = { for: "", values: {} }; blocks.push(cur); inValues = false; continue; }
    if (t === "[headers.values]") { inValues = true; continue; }
    if (t.startsWith("[")) { cur = null; inValues = false; continue; }
    const m = /^([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/.exec(t);
    if (!m || !cur) continue;
    if (inValues) cur.values[m[1].toLowerCase()] = m[2];
    else if (m[1] === "for") cur.for = m[2];
  }
  return blocks;
}

async function main() {
  console.log(`HotelSync deploy check: ${base.origin}  mode=${LOCAL ? "LOCAL (some checks N/A)" : "DEPLOYED"}  GET-only\n`);

  // 1. HTTPS
  if (LOCAL) na("HTTPS", "local server is plain http");
  else check(base.protocol === "https:", "HTTPS", `scheme is ${base.protocol}`);
  if (!LOCAL) {
    const plain = new URL(base);
    plain.protocol = "http:";
    try {
      const r = await fetch(plain, { method: "GET", redirect: "manual" });
      const loc = r.headers.get("location") ?? "";
      check([301, 302, 307, 308].includes(r.status) && loc.startsWith("https://"), "http:// redirects to https://", `status ${r.status} location ${loc || "(none)"}`);
    } catch (e) {
      warn("http:// redirects to https://", `could not connect on port 80: ${e instanceof Error ? e.message : e}`);
    }
  }

  // 2. Root + security headers matching netlify.toml
  const root = await get("/", { accept: "text/html" });
  if (root.error) { fail("GET /", root.error); return; }
  check(root.res.status === 200 && /text\/html/i.test(h(root.res, "content-type")) && /<div id="root"/.test(root.text), "GET / returns the SPA shell (200 HTML)", `status ${root.res.status} type ${h(root.res, "content-type")}`);

  const blocks = existsSync(tomlPath) ? parseHeaders(tomlPath) : [];
  const want = (p) => blocks.find((b) => b.for === p)?.values ?? {};
  if (!blocks.length) warn("netlify.toml headers", `${tomlPath} not readable/empty; header comparison skipped`);
  if (LOCAL) {
    na("security headers match netlify.toml", "vite preview does not apply netlify.toml [[headers]]");
    na("HSTS", "https only");
  } else if (blocks.length) {
    const wantAll = want("/*");
    for (const [name, value] of Object.entries(wantAll)) {
      const got = h(root.res, name);
      check(got === value, `header ${name} matches netlify.toml`, got ? `got "${got.slice(0, 160)}"` : "missing");
    }
    const csp = h(root.res, "content-security-policy");
    check(csp !== "" && !/unsafe-inline|unsafe-eval/.test(csp) && /frame-ancestors 'none'/.test(csp), "CSP has no unsafe-inline/unsafe-eval and frame-ancestors 'none'");
    const imgSrc = /(?:^|;)\s*img-src ([^;]*)/.exec(csp)?.[1] ?? "";
    check(imgSrc.trim() === "'self'", "CSP img-src is 'self' only", `img-src: ${imgSrc || "(absent)"}`);
    check(/max-age=(\d{8,})/.test(h(root.res, "strict-transport-security")), "HSTS present with long max-age");
  }

  // 2b. Supabase CSP pin injected at build time (build/supabaseCsp.ts): the meta policy must name one exact origin.
  const metaCsp = [...root.text.matchAll(/<meta[^>]*http-equiv="Content-Security-Policy"[^>]*content="([^"]*)"/g)].map((m) => m[1].replace(/&#39;|&apos;/g, "'"));
  const pinOk = metaCsp.length === 1 && /^connect-src 'self' (https:\/\/[a-z0-9]{10,40}\.supabase\.co|http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?)$/.test(metaCsp[0]);
  check(pinOk, "index.html pins CSP connect-src to one exact Supabase origin (meta, no wildcard)", metaCsp.length ? `meta: ${metaCsp.join(" | ").slice(0, 160)}` : "no CSP meta found (was VITE_SUPABASE_URL set at build time?)");

  // 3. SPA deep links
  for (const p of ["/login", "/dashboard", "/rooms", "/agents", "/some/unknown/deep-link"]) {
    const r = await get(p, { accept: "text/html" });
    if (r.error) { fail(`deep link ${p}`, r.error); continue; }
    check(r.res.status === 200 && /text\/html/i.test(h(r.res, "content-type")) && /<div id="root"/.test(r.text), `deep link ${p} returns the app (200 HTML)`, `status ${r.res.status} type ${h(r.res, "content-type")}`);
  }

  // 4. index.html cache rule
  const idx = await get("/index.html", { accept: "text/html" });
  if (!idx.error) {
    const cc = h(idx.res, "cache-control");
    if (LOCAL) na("/index.html Cache-Control no-cache", "header comes from netlify.toml");
    else check(/no-cache|no-store|max-age=0/.test(cc), "/index.html revalidates (no-cache)", `cache-control: ${cc || "(none)"}`);
  }

  // 5. manifest + service worker
  const man = await get("/manifest.webmanifest");
  if (man.error) fail("GET /manifest.webmanifest", man.error);
  else {
    const ct = h(man.res, "content-type");
    let parsed = null;
    try { parsed = JSON.parse(man.text); } catch { /* handled below */ }
    check(man.res.status === 200 && /manifest\+json|application\/json/.test(ct) && parsed?.name === "HotelSync", "/manifest.webmanifest 200, JSON manifest content type, name HotelSync", `status ${man.res.status} type ${ct}`);
    if (LOCAL) na("manifest content-type is application/manifest+json", `local server sent "${ct}"; netlify.toml sets it on Netlify`);
    else check(/application\/manifest\+json/.test(ct), "manifest content-type is application/manifest+json", ct);
  }
  const sw = await get("/sw.js");
  if (sw.error) fail("GET /sw.js", sw.error);
  else {
    check(sw.res.status === 200 && /javascript/.test(h(sw.res, "content-type")) && /addEventListener/.test(sw.text), "/sw.js 200 with a JavaScript content type", `status ${sw.res.status} type ${h(sw.res, "content-type")}`);
    const cc = h(sw.res, "cache-control");
    const maxAge = Number(/max-age=(\d+)/.exec(cc)?.[1] ?? 0);
    if (LOCAL) na("/sw.js not long-cached", `local cache-control "${cc || "(none)"}"; netlify.toml sets no-cache on Netlify`);
    else check(/no-cache|no-store/.test(cc) || (cc !== "" && maxAge === 0), "/sw.js not long-cached", `cache-control: ${cc || "(none)"}`);
  }
  // 6. API (Netlify Functions only exist on a deployed site)
  if (LOCAL) {
    na("/api/health returns JSON ok", "no Functions on vite preview (the SPA shell would be returned)");
    na("/api/* not cacheable", "no Functions locally");
    na("/api/hotel-agents unauthenticated returns 401", "no Functions locally");
  } else {
    const health = await get("/api/health");
    if (health.error) fail("GET /api/health", health.error);
    else {
      let body = null;
      try { body = JSON.parse(health.text); } catch { /* HTML means the SPA rewrite shadowed the function */ }
      check(health.res.status === 200 && /application\/json/.test(h(health.res, "content-type")) && body?.ok === true && body?.service === "hotelsync", "/api/health returns JSON {ok:true,service:hotelsync}", `status ${health.res.status} type ${h(health.res, "content-type")} ${body ? "" : "(body is not JSON: SPA rewrite may be shadowing the function)"}`);
      const cc = h(health.res, "cache-control");
      check(/no-store|no-cache|private/.test(cc) && !/public|s-maxage=[1-9]|max-age=[1-9]/.test(cc), "/api/health not cacheable", `cache-control: ${cc || "(none)"}`);
    }
    const agents = await get("/api/hotel-agents");
    if (agents.error) fail("GET /api/hotel-agents", agents.error);
    else {
      check(agents.res.status === 401, "/api/hotel-agents without auth returns 401", `status ${agents.res.status}`);
      const cc = h(agents.res, "cache-control");
      check(/no-store|no-cache|private/.test(cc) && !/public/.test(cc), "/api/hotel-agents response not cacheable", `cache-control: ${cc || "(none)"}`);
    }
    const me = await get("/api/me");
    if (!me.error) check(me.res.status === 401, "/api/me without auth returns 401", `status ${me.res.status}`);
  }

  // 7. Served bundle: hashed asset caching + secret scan of what is actually served
  const scriptSrcs = [...root.text.matchAll(/<(?:script|link)[^>]+(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  check(scriptSrcs.length > 0, "index.html references /assets/* bundles", "none found");
  const served = [];
  for (const p of [...new Set(scriptSrcs)]) {
    const r = await get(p);
    if (r.error || r.res.status !== 200) { fail(`GET ${p}`, r.error ?? `status ${r.res.status}`); continue; }
    served.push({ name: p, text: r.text });
    if (p.endsWith(".js") && !LOCAL) check(/immutable/.test(h(r.res, "cache-control")), `${p} long-cached immutable`, `cache-control: ${h(r.res, "cache-control") || "(none)"}`);
  }
  if (LOCAL) na("hashed assets Cache-Control immutable", "header comes from netlify.toml");

  const local = [];
  if (existsSync(join(distDir, "assets"))) {
    for (const f of readdirSync(join(distDir, "assets"))) {
      const p = join(distDir, "assets", f);
      if (statSync(p).isFile() && /\.(js|css|map|html)$/.test(f)) local.push({ name: `${distDir}/assets/${f}`, text: readFileSync(p, "utf8") });
    }
  } else {
    warn("local dist scan", `${distDir}/assets not found; only served files were scanned (run npm run build first)`);
  }
  // Patterns for secret VALUES that must never ship in browser code. Bare variable NAMES are allowed:
  // the UI help text legitimately says "the owner adds ANTHROPIC_API_KEY in Netlify".
  const patterns = [
    ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{8,}/],
    ["GitHub classic token", /ghp_[A-Za-z0-9]{20,}/],
    ["GitHub fine-grained token", /github_pat_[A-Za-z0-9_]{20,}/],
    ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{8,}/],
    ["service_role", /service_role/],
    ["ANTHROPIC_API_KEY assigned a value", /ANTHROPIC_API_KEY["']?\s*[:=]\s*["'`]?[A-Za-z0-9_\-]{16,}/],
    ["GITHUB_TOKEN assigned a value", /GITHUB_TOKEN["']?\s*[:=]\s*["'`]?[A-Za-z0-9_\-]{16,}/],
    ["AI_USAGE_SIGNING_SECRET assigned a value", /AI_USAGE_SIGNING_SECRET["']?\s*[:=]\s*["'`]?[A-Za-z0-9_\-]{16,}/],
    ["NETLIFY_API_TOKEN assigned a value", /NETLIFY_API_TOKEN["']?\s*[:=]\s*["'`]?[A-Za-z0-9_\-]{16,}/],
    ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ];
  const hits = [];
  for (const f of [...served, ...local]) for (const [label, re] of patterns) if (re.test(f.text)) hits.push(`${label} in ${f.name}`);
  // A legacy Supabase service-role key is a JWT whose payload is base64url JSON {"role":"service_role"},
  // so the /service_role/ text pattern cannot see it (Vera F7). Decode every JWT-shaped string and flag the role.
  // Payloads are decoded in memory only; nothing from them is printed except the role label and file name.
  for (const f of [...served, ...local]) {
    for (const m of f.text.matchAll(/eyJ[A-Za-z0-9_-]{5,}\.(eyJ[A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]*/g)) {
      try {
        const role = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"))?.role;
        if (role === "service_role") hits.push(`Supabase service_role JWT in ${f.name}`);
      } catch { /* not JSON: not a Supabase key */ }
    }
  }
  check(hits.length === 0, `no secret patterns in ${served.length} served + ${local.length} local bundle files`, hits.join("; "));
  // Optional: if the owner exports the real secret values locally, ensure they are not in the bundle.
  // Values are read from this process's environment only and never printed.
  for (const v of ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "AI_USAGE_SIGNING_SECRET"]) {
    const val = process.env[v];
    if (val && val.length >= 12) check(![...served, ...local].some((f) => f.text.includes(val)), `value of ${v} (from your shell) not found in bundle`);
  }
}

await main();
const count = (s) => results.filter((r) => r.status === s).length;
console.log(`\n${count("PASS")} passed, ${count("FAIL")} failed, ${count("WARN")} warnings, ${count("N/A")} not applicable (${LOCAL ? "local mode" : "deployed mode"})`);
console.log("Not covered: Netlify deploy state, hosted Supabase, Google sign-in, authenticated API calls.");
process.exit(count("FAIL") ? 1 : 0);
