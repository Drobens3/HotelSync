import { execFileSync } from "node:child_process";
import { assertEnv, env } from "./helpers/env";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Clean DB for every run (also guarantees the "exactly one super_admin" rule cannot break reruns). */
export default async function globalSetup() {
  assertEnv();
  if (process.env.E2E_SKIP_DB_RESET !== "1") {
    execFileSync("npx", ["supabase", "db", "reset"], { stdio: "inherit", env: { ...process.env, DO_NOT_TRACK: "1" } });
  }
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const a = await fetch(`${env.supabaseUrl}/auth/v1/health`, { headers: { apikey: env.publishableKey } });
      const r = await fetch(`${env.supabaseUrl}/rest/v1/`, { headers: { apikey: env.publishableKey } });
      if (a.ok && r.status < 500) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error("Supabase Auth/REST not healthy after db reset");
    await sleep(1000);
  }
}
