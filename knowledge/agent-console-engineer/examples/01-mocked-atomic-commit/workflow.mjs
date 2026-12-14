// Approval-bound atomic commit against a LOCAL MOCK of the GitHub Git Data API.
// No network call to github.com is made. Endpoint shapes follow docs/research/github-rest-api.md.
import http from "node:http";
import crypto from "node:crypto";
import assert from "node:assert/strict";

// ---------- mock GitHub (in-memory repo) ----------
const repo = { refs: { "heads/main": "c0" }, commits: { c0: { tree: "t0", parents: [] } }, trees: { t0: {} }, blobs: {}, calls: [] };
const id = (p) => p + crypto.randomBytes(4).toString("hex");
const server = http.createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const json = body ? JSON.parse(body) : {};
  repo.calls.push(`${req.method} ${req.url.replace("/repos/Drobens3/HotelSync", "")}`);
  const send = (s, o) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== "Bearer test-token") return send(401, { message: "Bad credentials" });
  let m;
  if (req.method === "GET" && (m = req.url.match(/git\/ref\/(heads\/\w+)$/))) return send(200, { ref: `refs/${m[1]}`, object: { sha: repo.refs[m[1]] } });
  if (req.method === "GET" && (m = req.url.match(/git\/commits\/(\w+)$/))) return send(200, { sha: m[1], tree: { sha: repo.commits[m[1]].tree } });
  if (req.method === "POST" && req.url.endsWith("git/blobs")) { const s = id("b"); repo.blobs[s] = json.content; return send(201, { sha: s }); }
  if (req.method === "POST" && req.url.endsWith("git/trees")) { const s = id("t"); repo.trees[s] = { ...repo.trees[json.base_tree], ...Object.fromEntries(json.tree.map((e) => [e.path, e.sha])) }; return send(201, { sha: s }); }
  if (req.method === "POST" && req.url.endsWith("git/commits")) { const s = id("c"); repo.commits[s] = { tree: json.tree, parents: json.parents, message: json.message }; return send(201, { sha: s, html_url: `https://github.com/Drobens3/HotelSync/commit/${s}` }); }
  if (req.method === "PATCH" && (m = req.url.match(/git\/refs\/(heads\/\w+)$/))) {
    const parent = repo.commits[json.sha]?.parents?.[0];
    if (!json.force && parent !== repo.refs[m[1]]) return send(422, { message: "Update is not a fast forward" });
    repo.refs[m[1]] = json.sha; return send(200, { object: { sha: json.sha } });
  }
  send(404, { message: "Not Found" });
});
await new Promise((r) => server.listen(0, r));
const API = `http://127.0.0.1:${server.address().port}/repos/Drobens3/HotelSync`;
const gh = async (method, p, body) => {
  const r = await fetch(API + p, { method, headers: { authorization: "Bearer test-token", accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10" }, body: body && JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};

// ---------- proposal + approval store (would be Postgres tables) ----------
const hash = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const proposals = new Map();
function createProposal(files, baseSha) {
  const p = { id: id("p"), files, baseSha, payloadSha256: hash({ files, baseSha }), status: "pending", expiresAt: Date.now() + 24 * 3600e3 };
  proposals.set(p.id, p); return p;
}
async function approveAndCommit({ proposalId, approver, presentedHash }) {
  const p = proposals.get(proposalId);
  if (approver.platformRole !== "super_admin") return { ok: false, reason: "forbidden" };
  if (!p || p.status !== "pending") return { ok: false, reason: "not_pending" };        // duplicate / rejected
  if (Date.now() > p.expiresAt) return { ok: false, reason: "expired" };
  if (presentedHash !== p.payloadSha256 || hash({ files: p.files, baseSha: p.baseSha }) !== p.payloadSha256) return { ok: false, reason: "hash_mismatch" };
  p.status = "approved";                                                                  // atomic consume (UPDATE ... WHERE status='pending')
  const head = (await gh("GET", "/git/ref/heads/main")).json.object.sha;
  if (head !== p.baseSha) { p.status = "stale"; return { ok: false, reason: "stale_base" }; }
  const baseTree = (await gh("GET", `/git/commits/${head}`)).json.tree.sha;
  const tree = [];
  for (const f of p.files) tree.push({ path: f.path, mode: "100644", type: "blob", sha: (await gh("POST", "/git/blobs", { content: f.content, encoding: "utf-8" })).json.sha });
  const t = (await gh("POST", "/git/trees", { base_tree: baseTree, tree })).json.sha;
  const c = (await gh("POST", "/git/commits", { message: `Dev console proposal ${p.id}`, tree: t, parents: [head] })).json;
  const upd = await gh("PATCH", "/git/refs/heads/main", { sha: c.sha, force: false });
  if (upd.status !== 200) { p.status = "conflict"; return { ok: false, reason: "ref_update_rejected", status: upd.status }; }
  p.status = "committed"; return { ok: true, commit: c.sha, url: c.html_url };
}
const reject = (id) => { const p = proposals.get(id); if (p?.status === "pending") p.status = "rejected"; };

// ---------- scenarios ----------
const admin = { platformRole: "super_admin" }, staff = { platformRole: "user" };
const files = [{ path: "src/components/weather/WeatherCard.tsx", content: "export const days = 3;\n" }];

const p1 = createProposal(files, "c0");
let r = await approveAndCommit({ proposalId: p1.id, approver: staff, presentedHash: p1.payloadSha256 });
assert.equal(r.reason, "forbidden"); console.log("PASS non-admin approval refused:", r);
r = await approveAndCommit({ proposalId: p1.id, approver: admin, presentedHash: "0".repeat(64) });
assert.equal(r.reason, "hash_mismatch"); console.log("PASS approval for different content refused:", r);
const before = repo.calls.length;
r = await approveAndCommit({ proposalId: p1.id, approver: admin, presentedHash: p1.payloadSha256 });
assert.ok(r.ok); console.log("PASS approved → one commit:", r.commit, "calls:", repo.calls.slice(before));
r = await approveAndCommit({ proposalId: p1.id, approver: admin, presentedHash: p1.payloadSha256 });
assert.equal(r.reason, "not_pending"); console.log("PASS duplicate approval refused:", r);

const p2 = createProposal(files, "c0");                     // based on old head → stale
r = await approveAndCommit({ proposalId: p2.id, approver: admin, presentedHash: p2.payloadSha256 });
assert.equal(r.reason, "stale_base"); console.log("PASS stale proposal refused, no commit:", r);

const head = repo.refs["heads/main"];
const p3 = createProposal(files, head); reject(p3.id);
const commitsBefore = Object.keys(repo.commits).length;
r = await approveAndCommit({ proposalId: p3.id, approver: admin, presentedHash: p3.payloadSha256 });
assert.equal(r.reason, "not_pending"); assert.equal(Object.keys(repo.commits).length, commitsBefore);
console.log("PASS rejected proposal cannot be committed:", r);

const p4 = createProposal(files, head); p4.expiresAt = Date.now() - 1;
r = await approveAndCommit({ proposalId: p4.id, approver: admin, presentedHash: p4.payloadSha256 });
assert.equal(r.reason, "expired"); console.log("PASS expired proposal refused:", r);

console.log("total commits created:", Object.keys(repo.commits).length - 1, "(expected 1)");
server.close();
