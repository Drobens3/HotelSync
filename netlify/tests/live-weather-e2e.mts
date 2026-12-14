// LIVE end-to-end test for GET /api/weather: LOCAL Supabase (real auth + RLS) + REAL Open-Meteo.
// Not part of `vitest run`. Run:
//   NODE_USE_ENV_PROXY=1 node --experimental-strip-types --env-file=.env.local netlify/tests/live-weather-e2e.mts
// Needs `npx supabase start`, migrations applied, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, MAILPIT_URL
// in the git-ignored .env.local. Creates throwaway users (fictional addresses, random passwords);
// prints no secrets. OPEN_METEO_API_KEY is cleared so the free endpoint is used.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

process.env.OPEN_METEO_API_KEY = "";
const { default: weather } = await import("../functions/weather.mts");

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
const call = async (qs: string, token?: string) => {
  const res = await weather(
    new Request(`http://localhost/api/weather${qs}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }),
    { requestId: "live-test" } as never,
  );
  return { res, body: (await res.json()) as Record<string, any> };
};

async function newUser(label: string) {
  const email = `live-wx-${label}-${randomBytes(6).toString("hex")}@example.test`;
  const password = `Aa1-${randomBytes(12).toString("hex")}`;
  const sb = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const su = await sb.auth.signUp({ email, password, options: { data: { full_name: "Live Weather Test" } } });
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
  if (!link) throw new Error("No confirmation email found in Mailpit");
  await fetch(link, { redirect: "manual" });
  const si = await sb.auth.signInWithPassword({ email, password });
  if (si.error || !si.data.session) throw new Error(`signIn failed: ${si.error?.message}`);
  return { sb, token: si.data.session.access_token };
}

const owner = await newUser("owner");
const stranger = await newUser("other");
console.log("two throwaway users created and signed in");

// Owner creates an organization with DEMO data (Miami Beach, America/New_York, USD) via the real RPC.
const rpc = await owner.sb.rpc("create_organization", {
  p_org_name: "Live Weather Test Org",
  p_property_name: "HotelSync Grand Hotel",
  p_timezone: "America/New_York",
  p_currency: "USD",
  p_with_demo_data: true,
});
if (rpc.error) {
  console.error("create_organization failed:", rpc.error.message);
  process.exit(1);
}
const props = await owner.sb.from("properties").select("id, latitude, longitude, timezone, currency, is_demo");
const prop = props.data?.[0];
console.log("property as seen by owner:", JSON.stringify(prop));
if (!prop) process.exit(1);

// 1. Owner: real token -> real RLS read -> real Open-Meteo call
let a = await call(`?property_id=${prop.id}`, owner.token);
for (let i = 0; i < 2 && a.res.status === 502; i++) { await sleep(1500); a = await call(`?property_id=${prop.id}`, owner.token); }
console.log(JSON.stringify({ ...a.body, daily: Array.isArray(a.body.daily) ? `[${a.body.daily.length} days]` : a.body.daily }, null, 2));
check("owner -> 200", a.res.status === 200, `status ${a.res.status}`);
check("Cache-Control private, max-age=300", a.res.headers.get("cache-control") === "private, max-age=300");
check("location comes from the DB row", Math.abs(a.body.location?.latitude - 25.7907) < 1e-6 && a.body.location?.timezone === "America/New_York");
check("USD property -> imperial", a.body.units?.system === "imperial" && a.body.units?.temperature === "°F");
check("5-day forecast", a.body.daily?.length === 5);
check("attribution present", a.body.attribution?.text === "Weather data by Open-Meteo.com" && a.body.attribution?.license === "CC BY 4.0");
check("first call cached=false", a.body.cached === false);

// 2. Second call -> in-memory cache
const b = await call(`?property_id=${prop.id}`, owner.token);
check("second call cached=true, same fetched_at", b.res.status === 200 && b.body.cached === true && b.body.fetched_at === a.body.fetched_at);

// 3. Another authenticated user (not a member) -> RLS hides the row -> 404
const c = await call(`?property_id=${prop.id}`, stranger.token);
check("non-member -> 404 not_found (RLS)", c.res.status === 404 && c.body.error?.code === "not_found", `status ${c.res.status}`);

// 4. Validation / auth
check("invalid uuid -> 400", (await call("?property_id=nope", owner.token)).res.status === 400);
check("random uuid -> 404", (await call("?property_id=00000000-0000-4000-8000-000000000000", owner.token)).res.status === 404);
check("no token -> 401", (await call(`?property_id=${prop.id}`)).res.status === 401);
check("anon key as bearer -> 401", (await call(`?property_id=${prop.id}`, key)).res.status === 401);

// 5. A property without coordinates -> 422 (owner can update lat/lon/timezone only; clear via update)
const clr = await owner.sb.from("properties").update({ latitude: null, longitude: null }).eq("id", prop.id);
if (clr.error) console.log(`note: could not clear coordinates (${clr.error.message}); 422 check skipped`);
else {
  const d = await call(`?property_id=${prop.id}`, owner.token);
  check("no coordinates -> 422 no_coordinates", d.res.status === 422 && d.body.error?.code === "no_coordinates", `status ${d.res.status}`);
}

console.log(failures === 0 ? "\nLIVE TEST PASSED" : `\nLIVE TEST FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
