// MOCKED external services for Development Agent Console tests. These are LOCAL HTTP servers on 127.0.0.1;
// no request reaches api.anthropic.com, api.github.com or api.netlify.com. Endpoint shapes follow
// docs/research/claude-api.md, docs/research/github-rest-api.md and docs/research/netlify.md.
// Used by netlify/lib/devConsole/devConsole.test.ts and netlify/tests/live-dev-console.mts.
import http from "node:http";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";

const sha = () => randomBytes(20).toString("hex");

async function readBody(req: http.IncomingMessage): Promise<string> {
  let body = "";
  for await (const c of req) body += c;
  return body;
}
function send(res: http.ServerResponse, status: number, obj: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}
async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

// ------------------------------------------------------------------ Claude (MOCKED)
export interface ClaudeReply {
  status?: number;
  body: unknown;
}
export function claudeToolUse(input: unknown, text = "Here is my proposal.") {
  return {
    status: 200,
    body: {
      id: "msg_mock", type: "message", role: "assistant", model: "mock",
      content: [{ type: "text", text }, { type: "tool_use", id: "toolu_mock", name: "propose_code_change", input }],
      stop_reason: "tool_use",
      usage: { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    },
  };
}
export function claudeText(text: string) {
  return {
    status: 200,
    body: { id: "msg_mock", type: "message", role: "assistant", model: "mock", content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 800, output_tokens: 50 } },
  };
}

export async function startMockClaude(expectedKey: string) {
  const state = { calls: [] as { headers: http.IncomingHttpHeaders; body: Record<string, unknown> }[], next: [] as ClaudeReply[] };
  const server = http.createServer(async (req, res) => {
    const body = await readBody(req);
    if (req.method !== "POST" || req.url !== "/v1/messages") return send(res, 404, { type: "error", error: { type: "not_found_error" } });
    if (req.headers["x-api-key"] !== expectedKey) return send(res, 401, { type: "error", error: { type: "authentication_error" } });
    state.calls.push({ headers: req.headers, body: JSON.parse(body) as Record<string, unknown> });
    const reply = state.next.shift() ?? claudeText("ok");
    send(res, reply.status ?? 200, reply.body);
  });
  const url = await listen(server);
  return { url, state, close: () => new Promise<void>((r) => server.close(() => r())) };
}

// ------------------------------------------------------------------ GitHub (MOCKED in-memory repository)
export interface MockRepo {
  refs: Record<string, string>;
  commits: Record<string, { tree: string; parents: string[]; message: string }>;
  trees: Record<string, Record<string, string>>; // tree sha -> path -> blob sha
  blobs: Record<string, string>;
  calls: string[];
  failRefUpdateWith?: number;
}

export async function startMockGitHub(opts: { token: string; owner: string; repo: string; files: Record<string, string> }) {
  const repo: MockRepo = { refs: {}, commits: {}, trees: {}, blobs: {}, calls: [] };
  const addBlob = (content: string) => {
    const s = sha();
    repo.blobs[s] = content;
    return s;
  };
  const t0 = sha();
  repo.trees[t0] = Object.fromEntries(Object.entries(opts.files).map(([p, c]) => [p, addBlob(c)]));
  const c0 = sha();
  repo.commits[c0] = { tree: t0, parents: [], message: "initial" };
  repo.refs["heads/main"] = c0;
  const prefix = `/repos/${opts.owner}/${opts.repo}`;

  const server = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const u = new URL(req.url ?? "/", "http://x");
    const p = u.pathname.startsWith(prefix) ? u.pathname.slice(prefix.length) : u.pathname;
    repo.calls.push(`${req.method} ${p}`);
    if (req.headers.authorization !== `Bearer ${opts.token}`) return send(res, 401, { message: "Bad credentials" });
    if (req.headers["x-github-api-version"] !== "2026-03-10") return send(res, 400, { message: "missing api version" });
    let m: RegExpMatchArray | null;
    if (req.method === "GET" && (m = p.match(/^\/git\/ref\/(heads\/.+)$/))) {
      const s = repo.refs[decodeURIComponent(m[1])];
      return s ? send(res, 200, { ref: `refs/${m[1]}`, object: { sha: s, type: "commit" } }) : send(res, 404, { message: "Not Found" });
    }
    if (req.method === "GET" && (m = p.match(/^\/git\/commits\/([0-9a-f]{40})$/))) {
      const c = repo.commits[m[1]];
      return c ? send(res, 200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((s) => ({ sha: s })) }) : send(res, 404, { message: "Not Found" });
    }
    if (req.method === "GET" && (m = p.match(/^\/contents\/(.+)$/))) {
      const path = m[1].split("/").map(decodeURIComponent).join("/");
      const ref = u.searchParams.get("ref") ?? repo.refs["heads/main"];
      const c = repo.commits[ref];
      const blob = c ? repo.trees[c.tree][path] : undefined;
      if (!blob) return send(res, 404, { message: "Not Found" });
      return send(res, 200, { type: "file", path, sha: blob, encoding: "base64", content: Buffer.from(repo.blobs[blob]).toString("base64") });
    }
    if (req.method === "POST" && p === "/git/blobs") return send(res, 201, { sha: addBlob(String(body.content)) });
    if (req.method === "POST" && p === "/git/trees") {
      const base = repo.trees[String(body.base_tree)];
      if (!base) return send(res, 422, { message: "base_tree not found" });
      const s = sha();
      const entries = body.tree as { path: string; sha: string }[];
      repo.trees[s] = { ...base, ...Object.fromEntries(entries.map((e) => [e.path, e.sha])) };
      return send(res, 201, { sha: s });
    }
    if (req.method === "POST" && p === "/git/commits") {
      const s = sha();
      repo.commits[s] = { tree: String(body.tree), parents: body.parents as string[], message: String(body.message) };
      return send(res, 201, { sha: s, html_url: `https://github.com/${opts.owner}/${opts.repo}/commit/${s}` });
    }
    if (req.method === "PATCH" && (m = p.match(/^\/git\/refs\/(heads\/.+)$/))) {
      const ref = decodeURIComponent(m[1]);
      if (repo.failRefUpdateWith) return send(res, repo.failRefUpdateWith, { message: "Update is not a fast forward" });
      const parent = repo.commits[String(body.sha)]?.parents?.[0];
      if (body.force !== false && body.force !== undefined) return send(res, 400, { message: "force not allowed in mock" });
      if (parent !== repo.refs[ref]) return send(res, 422, { message: "Update is not a fast forward" });
      repo.refs[ref] = String(body.sha);
      return send(res, 200, { ref: `refs/${ref}`, object: { sha: body.sha } });
    }
    send(res, 404, { message: "Not Found" });
  });
  const url = await listen(server);

  /** Simulates someone else pushing to main (changes the given files). */
  const pushExternal = (changes: Record<string, string>) => {
    const head = repo.refs["heads/main"];
    const t = sha();
    repo.trees[t] = { ...repo.trees[repo.commits[head].tree], ...Object.fromEntries(Object.entries(changes).map(([pp, c]) => [pp, addBlob(c)])) };
    const c = sha();
    repo.commits[c] = { tree: t, parents: [head], message: "external" };
    repo.refs["heads/main"] = c;
    return c;
  };
  const fileAt = (commit: string, path: string) => {
    const b = repo.trees[repo.commits[commit].tree][path];
    return b ? repo.blobs[b] : undefined;
  };
  const writes = () => repo.calls.filter((c) => !c.startsWith("GET")).length;
  return { url, repo, pushExternal, fileAt, writes, close: () => new Promise<void>((r) => server.close(() => r())) };
}

// ------------------------------------------------------------------ Netlify deploys API (MOCKED)
export async function startMockNetlify(opts: { token: string; siteId: string }) {
  const state = { deploys: [] as { id: string; state: string; commit_ref: string; deploy_ssl_url: string }[] };
  const server = http.createServer(async (req, res) => {
    await readBody(req);
    if (req.headers.authorization !== `Bearer ${opts.token}`) return send(res, 401, { message: "unauthorized" });
    if (req.method === "GET" && req.url?.startsWith(`/api/v1/sites/${opts.siteId}/deploys`)) return send(res, 200, state.deploys);
    send(res, 404, { message: "not found" });
  });
  const url = await listen(server);
  return { url, state, close: () => new Promise<void>((r) => server.close(() => r())) };
}
