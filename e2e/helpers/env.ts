import fs from "node:fs";
import path from "node:path";

/** Reads the git-ignored .env.local of the local Supabase stack at runtime. Never prints values. */
function parse(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const file = parse(path.resolve(process.cwd(), ".env.local"));
const get = (k: string): string => process.env[k] ?? file[k] ?? "";

export const env = {
  supabaseUrl: get("VITE_SUPABASE_URL") || get("SUPABASE_URL"),
  publishableKey: get("VITE_SUPABASE_PUBLISHABLE_KEY") || get("SUPABASE_PUBLISHABLE_KEY"),
  mailpitUrl: get("MAILPIT_URL"),
  dbUrl: get("SUPABASE_DB_URL"),
};

export function assertEnv(): void {
  const missing = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Missing local stack settings in .env.local: ${missing.join(", ")}`);
}
