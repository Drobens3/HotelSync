// LIVE test for GET /api/me against the LOCAL Supabase stack (not part of `vitest run`).
// Run:  node --experimental-strip-types --env-file=.env.local netlify/tests/live-me.mts
// Needs: `npx supabase start` running, Ellis's migrations applied, SUPABASE_URL,
// SUPABASE_PUBLISHABLE_KEY and MAILPIT_URL in the git-ignored .env.local.
// It creates a throwaway user (fictional address, random password) and prints no secrets.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import me from "../functions/me.mts";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const mailpit = process.env.MAILPIT_URL;
if (!url || !key || !mailpit) {
  console.error("Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / MAILPIT_URL (see .env.local)");
  process.exit(2);
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) {
  console.error("Refusing to run: SUPABASE_URL is not a local address");
  process.exit(2);
}

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const callMe = (token?: string) =>
  me(
    new Request("http://localhost/api/me", { headers: token ? { authorization: `Bearer ${token}` } : {} }),
    { requestId: "live-test" } as never,
  );

const email = `live-${randomBytes(6).toString("hex")}@example.test`;
const password = `Aa1-${randomBytes(12).toString("hex")}`;
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const signUp = await supabase.auth.signUp({ email, password, options: { data: { full_name: "Live Test" } } });
if (signUp.error) {
  console.error("signUp failed:", signUp.error.message);
  process.exit(1);
}
console.log(`signed up ${email} (confirmation required: ${!signUp.data.session})`);

// Confirm via Mailpit
let link: string | undefined;
for (let i = 0; i < 20 && !link; i++) {
  const list = (await (await fetch(`${mailpit}/api/v1/messages?limit=50`)).json()) as {
    messages: { ID: string; To: { Address: string }[] }[];
  };
  const msg = list.messages.find((m) => m.To.some((t) => t.Address.toLowerCase() === email));
  if (msg) {
    const full = (await (await fetch(`${mailpit}/api/v1/message/${msg.ID}`)).json()) as { HTML?: string; Text?: string };
    link = /https?:\/\/[^\s"'<>]*\/auth\/v1\/verify\?[^\s"'<>]+/.exec(`${full.HTML ?? ""} ${full.Text ?? ""}`)?.[0].replaceAll("&amp;", "&");
  }
  if (!link) await sleep(500);
}
if (!link) {
  console.error("No confirmation email found in Mailpit");
  process.exit(1);
}
const verify = await fetch(link, { redirect: "manual" });
check("email confirmation link accepted", verify.status >= 200 && verify.status < 400, `HTTP ${verify.status}`);

const signIn = await supabase.auth.signInWithPassword({ email, password });
if (signIn.error || !signIn.data.session) {
  console.error("signIn failed:", signIn.error?.message);
  process.exit(1);
}
const token = signIn.data.session.access_token;

// 1. real token
const ok = await callMe(token);
const body = (await ok.json()) as { user?: { id: string; email: string }; platform_role?: string; memberships?: unknown[]; error?: unknown };
check("real token -> 200", ok.status === 200, `status ${ok.status}${ok.status !== 200 ? ` body ${JSON.stringify(body)}` : ""}`);
check("user.id matches signed-in user", body.user?.id === signIn.data.user?.id);
check("user.email matches", body.user?.email?.toLowerCase() === email);
check("platform_role is 'user'", body.platform_role === "user", String(body.platform_role));
check("memberships is an empty array for a new user", Array.isArray(body.memberships) && body.memberships.length === 0);

// 2. tampered token (flip a char in the signature)
const parts = token.split(".");
const sig = parts[2];
parts[2] = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
const bad = await callMe(parts.join("."));
check("tampered signature -> 401", bad.status === 401, `status ${bad.status}`);

// 3. tampered payload
const p = token.split(".");
p[1] = p[1].slice(0, -2) + (p[1].endsWith("AA") ? "BB" : "AA");
check("tampered payload -> 401", (await callMe(p.join("."))).status === 401);

// 4. anon key and no token
check("publishable (anon) key as bearer -> 401", (await callMe(key)).status === 401);
check("no token -> 401", (await callMe()).status === 401);

console.log(failures === 0 ? "\nLIVE TEST PASSED" : `\nLIVE TEST FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
