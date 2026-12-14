#!/usr/bin/env node
// Minimal LOCAL full-stack server: static `dist/` (with the netlify.toml SPA rewrite) plus every
// netlify/functions/*.mts default export mounted at its `config.path`, on 127.0.0.1:8888.
//
// Why this exists: `netlify dev` was tried first (netlify-cli 27.29.0 via npx, --offline). It aborts in the
// sandbox because its edge-functions proxy downloads Deno from dl.deno.land (blocked) - see docs/evidence/local-demo/README.md.
//
// Honest trade-offs versus real Netlify:
//   - No Netlify runtime: `context` is a stub ({ requestId, ip, params }); `Netlify.env` is undefined, so functions
//     fall back to process.env (which is how the code is written). No background functions, no edge functions.
//   - Netlify's [[headers]] (CSP, HSTS, ...) from netlify.toml are NOT applied, so CSP violations would not show here.
//     scripts/check_netlify_toml.py and the deployed-site smoke check cover headers separately.
//   - Path matching supports exact paths and `:param` segments (all this repo uses), not `*` globs.
//   - Static serving is simple (no redirects other than the "/* -> /index.html 200" SPA fallback).
//
// Usage:  npm run build && node scripts/dev-functions.mjs        (needs .env.local from scripts/local-env.sh)
// Live AI stays OFF: AI_LIVE_ENABLED / ANTHROPIC_API_KEY / GITHUB_TOKEN are removed from the environment on start.
// Weather calls the real Open-Meteo (set NODE_USE_ENV_PROXY=1 behind a proxy).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.DEV_FUNCTIONS_PORT ?? 8888);
const HOST = "127.0.0.1";
const DIST = path.join(root, "dist");
const FUNCS = path.join(root, "netlify", "functions");

// --- env: only the local Supabase settings are read from .env.local (never printed) ---
const envFile = path.join(root, ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
for (const k of ["AI_LIVE_ENABLED", "ANTHROPIC_API_KEY", "GITHUB_TOKEN", "AI_USAGE_SIGNING_SECRET", "NETLIFY_API_TOKEN"]) delete process.env[k];

// --- routes ---
const routes = [];
for (const file of fs.readdirSync(FUNCS).filter((f) => /\.mts$/.test(f) && !/\.test\./.test(f)).sort()) {
  const mod = await import(pathToFileURL(path.join(FUNCS, file)).href);
  const paths = [].concat(mod.config?.path ?? []);
  if (typeof mod.default !== "function" || paths.length === 0) continue;
  for (const p of paths) {
    const names = [];
    const re = new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:([A-Za-z_]+)/g, (_, n) => (names.push(n), "([^/]+)")) + "/?$");
    routes.push({ re, names, handler: mod.default, file, pattern: p });
  }
}
// more specific (longer) patterns first
routes.sort((a, b) => b.pattern.length - a.pattern.length);

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".map": "application/json" };

function serveStatic(req, res, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400).end(); // malformed percent-encoding (Vera, Phase 9): refuse instead of crashing
    return;
  }
  let file = path.join(DIST, path.normalize(decoded));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html"); // SPA rewrite (status 200)
  res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream", "x-content-type-options": "nosniff" });
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  const route = routes.find((r) => r.re.test(url.pathname));
  if (!route) {
    if (url.pathname.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "not_found", message: "No such function" } })); return; }
    return serveStatic(req, res, url.pathname);
  }
  try {
    const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(route.re.exec(url.pathname)[i + 1])]));
    const hasBody = !["GET", "HEAD"].includes(req.method ?? "GET");
    const request = new Request(url, {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(", ") : v]])),
      body: hasBody ? Readable.toWeb(req) : undefined,
      ...(hasBody ? { duplex: "half" } : {}),
    });
    const context = { requestId: randomUUID(), ip: req.socket.remoteAddress, params, geo: {}, cookies: {}, site: {}, account: {}, server: { region: "local" } };
    const response = await route.handler(request, context);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res); else res.end();
  } catch (err) {
    console.error(`[dev-functions] ${route.file} threw: ${err instanceof Error ? err.message : String(err)}`);
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "internal_error", message: "Internal error" } }));
  }
}).listen(PORT, HOST, () => {
  console.log(`dev-functions: http://${HOST}:${PORT}  (static: dist/, functions: ${routes.map((r) => r.pattern).join(", ")})`);
  console.log("live AI: OFF (AI_LIVE_ENABLED / ANTHROPIC_API_KEY removed from the environment)");
});
