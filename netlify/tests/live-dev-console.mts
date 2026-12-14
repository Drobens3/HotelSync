// LIVE-ish integration run of the Development Agent Console handlers against the REAL local Supabase stack
// (real JWTs, real RLS, real RPCs/atomic approval), with MOCKED Claude and GitHub servers on 127.0.0.1.
// Not part of `vitest run`.
// Run:  node --experimental-strip-types --env-file=.env.local netlify/tests/live-dev-console.mts
// Needs: local stack running with migrations applied; SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, MAILPIT_URL;
//        psql on PATH (DATABASE_URL defaults to the local stack).
// What it does to the local DB: creates two throwaway users, promotes ONE with a temporary copy of
// supabase/manual/promote-super-admin.sql (email substituted), and ALWAYS demotes it again and deletes the
// test users and their console rows at the end (audit_logs rows stay: that table is append-only).
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { handleAgents, handleApprove, handleChat, handleProposals, wrap } from "../lib/devConsole/handlers.ts";
import { claudeToolUse, startMockClaude, startMockGitHub } from "./devConsoleMocks.ts";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const mailpit = process.env.MAILPIT_URL;
const DB = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!url || !key || !mailpit) {
  console.error("Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / MAILPIT_URL (see .env.local)");
  process.exit(2);
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url) || !/@(127\.0\.0\.1|localhost):/.test(DB)) {
  console.error("Refusing to run: SUPABASE_URL / DATABASE_URL are not local addresses");
  process.exit(2);
}

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const psql = (sql: string) => execFileSync("psql", [DB, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();

const existing = Number(psql("select count(*) from public.profiles where platform_role = 'super_admin'"));
if (existing !== 0) {
  console.error(`Refusing to run: the local DB already has ${existing} super_admin (the promote script allows exactly one).`);
  process.exit(2);
}

const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
async function newUser(label: string) {
  const email = `console-${label}-${randomBytes(5).toString("hex")}@example.test`;
  const password = `Aa1-${randomBytes(12).toString("hex")}`;
  const su = await anon.auth.signUp({ email, password });
  if (su.error) throw new Error(`signUp failed: ${su.error.message}`);
  let link: string | undefined;
  for (let i = 0; i < 20 && !link; i++) {
    const list = (await (await fetch(`${mailpit}/api/v1/messages?limit=50`)).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
    const msg = list.messages.find((m) => m.To.some((t) => t.Address.toLowerCase() === email));
    if (msg) {
      const full = (await (await fetch(`${mailpit}/api/v1/message/${msg.ID}`)).json()) as { HTML?: string; Text?: string };
      link = /https?:\/\/[^\s"'<>]*\/auth\/v1\/verify\?[^\s"'<>]+/.exec(`${full.HTML ?? ""} ${full.Text ?? ""}`)?.[0].replaceAll("&amp;", "&");
    }
    if (!link) await sleep(500);
  }
  if (!link) throw new Error("no confirmation email in Mailpit");
  await fetch(link, { redirect: "manual" });
  const client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error || !si.data.session) throw new Error(`signIn failed: ${si.error?.message}`);
  return { email, id: si.data.user!.id, token: si.data.session.access_token, client };
}

const agents = wrap(handleAgents);
const chat = wrap(handleChat);
const proposals = wrap(handleProposals);
const approve = wrap(handleApprove);
const H = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });
const post = (fn: typeof chat, path: string, token: string, body: unknown) =>
  fn(new Request(`http://localhost${path}`, { method: "POST", headers: H(token), body: JSON.stringify(body) }), { requestId: "live" });
const get = (fn: typeof chat, path: string, token: string) => fn(new Request(`http://localhost${path}`, { headers: H(token) }), { requestId: "live" });

const KEY = `mock-key-${randomBytes(8).toString("hex")}`;
const GH_TOKEN = `mock-gh-${randomBytes(8).toString("hex")}`;
const WEATHER = "src/components/weather/WeatherCard.tsx";
const claude = await startMockClaude(KEY);
const gh = await startMockGitHub({ token: GH_TOKEN, owner: "demo-owner", repo: "HotelSync", files: { [WEATHER]: "export const DAYS = 1;\n", "README.md": "# HotelSync\n" } });
Object.assign(process.env, {
  ANTHROPIC_API_KEY: KEY, ANTHROPIC_API_URL: claude.url,
  GITHUB_TOKEN: GH_TOKEN, GITHUB_OWNER: "demo-owner", GITHUB_REPO: "HotelSync", GITHUB_BRANCH: "main", GITHUB_API_URL: gh.url,
});
delete process.env.NETLIFY_API_TOKEN;
delete process.env.AI_DAILY_BUDGET_CENTS_DEV_AGENTS;
// Live-AI switch on for this process only (Claude is the loopback MOCK). Throwaway signing secret: stored in the
// LOCAL Vault for this run and removed in the cleanup (ADR-016).
process.env.AI_LIVE_ENABLED = "true";
const SIGNING = randomBytes(24).toString("hex");
process.env.AI_USAGE_SIGNING_SECRET = SIGNING;
if (psql("select count(*) from vault.secrets where name = 'ai_usage_signing_secret'") !== "0") {
  console.error("Refusing to run: the local Vault already holds ai_usage_signing_secret (not created by this script).");
  process.exit(2);
}
psql(`select vault.create_secret('${SIGNING}', 'ai_usage_signing_secret', 'live-dev-console test run')`);

const tmp = mkdtempSync(join(tmpdir(), "hs-promote-"));
let admin: Awaited<ReturnType<typeof newUser>> | undefined;
let plain: Awaited<ReturnType<typeof newUser>> | undefined;
try {
  admin = await newUser("admin");
  plain = await newUser("plain");

  // Promote with the REAL manual script (temp copy, email substituted).
  const script = readFileSync(new URL("../../supabase/manual/promote-super-admin.sql", import.meta.url), "utf8");
  if (!script.includes("CHANGE-ME@example.com")) throw new Error("promote script placeholder not found");
  const tmpFile = join(tmp, "promote.sql");
  writeFileSync(tmpFile, script.replace("CHANGE-ME@example.com", admin.email));
  execFileSync("psql", [DB, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", tmpFile], { stdio: "ignore" });
  check("promote-super-admin.sql promoted exactly one account", psql("select count(*) from public.profiles where platform_role = 'super_admin'") === "1");

  // --- authorization
  check("non-admin GET /api/dev-agents -> 403", (await get(agents, "/api/dev-agents", plain.token)).status === 403);
  check("non-admin chat -> 403 and no Claude call", (await post(chat, "/api/dev-agents/chat", plain.token, { agent_id: "qa-engineer", message: "hi" })).status === 403 && claude.state.calls.length === 0);
  check("anon key as bearer -> 401", (await get(agents, "/api/dev-agents", key)).status === 401);
  const list = await get(agents, "/api/dev-agents", admin.token);
  const lb = (await list.json()) as { agents: unknown[] };
  check("super_admin GET /api/dev-agents -> 200 with 15 agents", list.status === 200 && lb.agents.length === 15, `status ${list.status}`);

  // --- chat → proposal stored in the real DB
  const input = { summary: "Show three days", rationale: "Owner request", files: [{ path: WEATHER, action: "update", content: "export const DAYS = 3;\n" }] };
  claude.state.next.push(claudeToolUse(input));
  const c1 = await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "ui-designer-apple-liquid-glass", message: `Update ${WEATHER}` });
  const b1 = (await c1.json()) as { proposal?: { id: string; proposal_sha256: string }; conversation_id?: string; error?: unknown };
  check("chat with tool_use -> 200 + pending proposal", c1.status === 200 && !!b1.proposal, `status ${c1.status} ${c1.status !== 200 ? JSON.stringify(b1) : ""}`);
  const p1 = b1.proposal!;
  const dbRow = psql(`select status || ':' || proposal_sha256 || ':' || (encode(sha256(convert_to(canonical_payload,'UTF8')),'hex') = proposal_sha256) from public.dev_change_proposals where id = '${p1.id}'`);
  check("DB row pending, sha256 computed by Postgres equals the server's", dbRow === `pending:${p1.proposal_sha256}:true`, dbRow);
  check("usage reserved and settled in ai_usage (agent_kind dev)", psql(`select count(*) from public.ai_usage where agent_kind = 'dev' and user_id = '${admin.id}' and settled and nonce is not null`) === "1");
  check("messages stored (user + assistant)", psql(`select count(*) from public.dev_agent_messages where conversation_id = '${b1.conversation_id}'`) === "2");

  // --- RLS: the plain user sees nothing, cannot approve via PostgREST directly
  const { data: seen } = await plain.client.from("dev_change_proposals").select("id");
  check("plain user reads 0 proposals over PostgREST", (seen ?? []).length === 0);
  const direct = await plain.client.rpc("approve_proposal", { p_id: p1.id, p_sha256: p1.proposal_sha256 });
  check("plain user approve_proposal RPC -> error", !!direct.error, direct.error?.message);
  const upd = await admin.client.from("dev_change_proposals").update({ status: "approved" }).eq("id", p1.id).select("id");
  check("even super_admin cannot UPDATE status directly", !!upd.error || (upd.data ?? []).length === 0, upd.error?.message ?? "0 rows");

  // --- disallowed path
  claude.state.next.push(claudeToolUse({ ...input, files: [{ path: "netlify/functions/evil.mts", action: "create", content: "x" }] }));
  const c2 = (await (await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "ui-designer-apple-liquid-glass", message: "evil" })).json()) as { proposal: unknown; proposal_rejected: { reasons: string[] } | null };
  check("disallowed path rejected, nothing stored", c2.proposal === null && !!c2.proposal_rejected && psql("select count(*) from public.dev_change_proposals where files::text like '%evil.mts%'") === "0");

  // --- diff
  const d = (await (await get(proposals, `/api/dev-agents/proposals/${p1.id}`, admin.token)).json()) as { files: { diff: string }[] };
  check("detail diff shows -/+ lines", d.files?.[0]?.diff.includes("-export const DAYS = 1;") && d.files[0].diff.includes("+export const DAYS = 3;"));

  // --- approval: wrong sha, then concurrent double approve
  const wrong = await post(approve, `/api/dev-agents/proposals/${p1.id}/approve`, admin.token, { sha256: "0".repeat(64) });
  check("wrong sha256 -> 409, no GitHub writes", wrong.status === 409 && gh.writes() === 0);
  const [a, b] = await Promise.all([
    post(approve, `/api/dev-agents/proposals/${p1.id}/approve`, admin.token, { sha256: p1.proposal_sha256 }),
    post(approve, `/api/dev-agents/proposals/${p1.id}/approve`, admin.token, { sha256: p1.proposal_sha256 }),
  ]);
  const statuses = [a.status, b.status].sort();
  const commits = gh.repo.calls.filter((x) => x === "POST /git/commits").length;
  check("concurrent double approve -> one 200 and one 409", statuses[0] === 200 && statuses[1] === 409, statuses.join(","));
  check("exactly one commit created and the branch fast-forwarded", commits === 1 && gh.fileAt(gh.repo.refs["heads/main"], WEATHER) === "export const DAYS = 3;\n");
  const st = psql(`select status || ':' || (commit_sha = '${gh.repo.refs["heads/main"]}') from public.dev_change_proposals where id = '${p1.id}'`);
  check("DB status committed with the commit sha", st === "committed:true", st);

  // --- stale
  claude.state.next.push(claudeToolUse({ ...input, files: [{ path: WEATHER, action: "update", content: "export const DAYS = 5;\n" }] }));
  const p2 = ((await (await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "ui-designer-apple-liquid-glass", message: "five" })).json()) as { proposal: { id: string; proposal_sha256: string } }).proposal;
  gh.pushExternal({ [WEATHER]: "export const DAYS = 9;\n" });
  const writesBefore = gh.writes();
  const s = await post(approve, `/api/dev-agents/proposals/${p2.id}/approve`, admin.token, { sha256: p2.proposal_sha256 });
  check("stale base -> 409 stale, no GitHub writes", s.status === 409 && gh.writes() === writesBefore);
  check("DB status stale", psql(`select status from public.dev_change_proposals where id = '${p2.id}'`) === "stale");

  // --- reject is final
  claude.state.next.push(claudeToolUse({ ...input, files: [{ path: "docs/console-demo.md", action: "create", content: "# Demo\n" }] }));
  const p3 = ((await (await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "documentation-validator", message: "doc" })).json()) as { proposal: { id: string; proposal_sha256: string } }).proposal;
  const rj = await post(proposals, `/api/dev-agents/proposals/${p3.id}/reject`, admin.token, {});
  const ap = await post(approve, `/api/dev-agents/proposals/${p3.id}/approve`, admin.token, { sha256: p3.proposal_sha256 });
  check("reject -> 200; approve after reject -> 409", rj.status === 200 && ap.status === 409);

  // --- expired (expiry moved into the past by the DB owner)
  claude.state.next.push(claudeToolUse({ ...input, files: [{ path: "docs/console-demo-2.md", action: "create", content: "# Demo 2\n" }] }));
  const p4 = ((await (await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "documentation-validator", message: "doc2" })).json()) as { proposal: { id: string; proposal_sha256: string } }).proposal;
  psql(`update public.dev_change_proposals set expires_at = now() - interval '1 second' where id = '${p4.id}'`);
  const ex = await post(approve, `/api/dev-agents/proposals/${p4.id}/approve`, admin.token, { sha256: p4.proposal_sha256 });
  check("expired -> 410 and DB status expired", ex.status === 410 && psql(`select status from public.dev_change_proposals where id = '${p4.id}'`) === "expired");

  // --- budget + missing key
  const callsBefore = claude.state.calls.length;
  process.env.AI_DAILY_BUDGET_CENTS_DEV_AGENTS = "0";
  const bud = await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "qa-engineer", message: "hi" });
  check("budget exceeded -> 429 and no Claude call", bud.status === 429 && claude.state.calls.length === callsBefore);
  delete process.env.AI_DAILY_BUDGET_CENTS_DEV_AGENTS;
  delete process.env.ANTHROPIC_API_KEY;
  const nokey = await post(chat, "/api/dev-agents/chat", admin.token, { agent_id: "qa-engineer", message: "hi" });
  check("missing ANTHROPIC_API_KEY -> 503 ai_not_configured", nokey.status === 503 && ((await nokey.json()) as { error: { code: string } }).error.code === "ai_not_configured");

  // --- audit
  const audit = psql(`select string_agg(distinct action, ',' order by action) from public.audit_logs where entity_id in ('${p1.id}','${p2.id}','${p3.id}','${p4.id}')`);
  check("audit rows for created/approved/committed/stale/rejected/expired",
    ["dev_proposal.created", "dev_proposal.approved", "dev_proposal.committed", "dev_proposal.stale", "dev_proposal.rejected", "dev_proposal.expired"].every((x) => audit.includes(x)), audit);
} catch (err) {
  console.error("live run aborted:", err instanceof Error ? err.message : err);
  failures++;
} finally {
  // ALWAYS demote and clean up.
  const ids = [admin?.id, plain?.id].filter(Boolean).map((x) => `'${x}'`).join(",");
  if (ids) {
    psql(`update public.profiles set platform_role = 'user' where id in (${ids})`);
    psql(`delete from public.dev_agent_messages where created_by in (${ids})`);
    psql(`delete from public.dev_change_proposals where created_by in (${ids})`);
    psql(`delete from public.dev_agent_conversations where created_by in (${ids})`);
    psql(`delete from public.ai_usage where user_id in (${ids})`);
    psql(`delete from auth.users where id in (${ids})`);
  }
  psql("delete from vault.secrets where name = 'ai_usage_signing_secret'");
  const left = psql("select count(*) from public.profiles where platform_role = 'super_admin'");
  console.log(`cleanup: test users demoted and deleted; super_admin count now ${left}`);
  rmSync(tmp, { recursive: true, force: true });
  await claude.close();
  await gh.close();
}
console.log(failures === 0 ? "\nLIVE DEV CONSOLE RUN PASSED (Supabase real; Claude + GitHub MOCKED)" : `\nLIVE DEV CONSOLE RUN FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
