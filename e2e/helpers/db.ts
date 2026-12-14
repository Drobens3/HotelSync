import { execFileSync } from "node:child_process";
import { env } from "./env";

/** Runs SQL as the DB owner against the LOCAL stack only (test setup/teardown, never from the app). */
export function psql(sql: string): string {
  if (!/(127\.0\.0\.1|localhost)/.test(env.dbUrl)) throw new Error("Refusing to run SQL against a non-local database");
  return execFileSync("psql", [env.dbUrl, "-X", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], { encoding: "utf8" }).trim();
}

export function psqlFile(file: string): string {
  if (!/(127\.0\.0\.1|localhost)/.test(env.dbUrl)) throw new Error("Refusing to run SQL against a non-local database");
  return execFileSync("psql", [env.dbUrl, "-X", "-v", "ON_ERROR_STOP=1", "-f", file], { encoding: "utf8" });
}
