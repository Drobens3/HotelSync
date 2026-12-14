// Minimal static file server for browser examples (serves a directory on 127.0.0.1).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".css": "text/css" };
export async function serve(dir, routes = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (routes[url.pathname]) return routes[url.pathname](req, res);
    const file = path.join(dir, path.normalize(url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
export async function loadPlaywright() {
  const { createRequire } = await import("node:module");
  return createRequire(import.meta.url)("playwright"); // preinstalled globally in this environment
}
