import { execFileSync } from "node:child_process";
import { env } from "./env";

/** Exact hostname check (Vera, Phase 9): a substring match would accept e.g. localhost.example.net. */
function assertLocalDb(): void {
  let host = "";
  try {
    host = new URL(env.dbUrl).hostname;
  } catch {
    /* fall through: refuse */
  }
  if (!["127.0.0.1", "localhost", "[::1]", "::1"].includes(host)) throw new Error("Refusing to run SQL against a non-local database");
}

/** Runs SQL as the DB owner against the LOCAL stack only (test setup/teardown, never from the app). */
export function psql(sql: string): string {
  assertLocalDb();
  return execFileSync("psql", [env.dbUrl, "-X", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], { encoding: "utf8" }).trim();
}

export function psqlFile(file: string): string {
  assertLocalDb();
  return execFileSync("psql", [env.dbUrl, "-X", "-v", "ON_ERROR_STOP=1", "-f", file], { encoding: "utf8" });
}

/** Test setup only: make an existing auth user a member of an organization (there is no invitation flow yet). Local DB only. */
export function addMember(email: string, orgName: string, role: "owner" | "manager" | "front_desk" | "housekeeping" | "accountant" | "viewer"): void {
  if (!/^[\w.+@-]+$/.test(email) || !/^[\w .-]+$/.test(orgName)) throw new Error("unexpected characters in test fixture values");
  const n = psql(
    `insert into public.organization_members (organization_id, user_id, role)
     select o.id, u.id, '${role}' from public.organizations o, auth.users u where o.name = '${orgName}' and u.email = '${email}' returning 1`,
  );
  if (!n.startsWith("1")) throw new Error("member not added");
}
