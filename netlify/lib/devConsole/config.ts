// Server-only configuration for the Development Agent Console. Values come from Netlify environment
// variables ("Contains secret values" for tokens). Nothing here is ever returned to a client except the
// booleans/targets produced by publicConfig(). The *_API_URL overrides exist ONLY so tests can point the
// code at local mock servers; production leaves them unset.
function readEnv(name: string): string | undefined {
  const fromNetlify = (globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }).Netlify?.env?.get(name);
  const value = fromNetlify ?? process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export interface AnthropicConfig {
  apiKey: string;
  baseUrl: string;
}
export function getAnthropicConfig(): AnthropicConfig | null {
  const apiKey = readEnv("ANTHROPIC_API_KEY");
  if (!apiKey) return null;
  return { apiKey, baseUrl: readEnv("ANTHROPIC_API_URL") ?? "https://api.anthropic.com" };
}

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  apiUrl: string;
}
const NAME = /^[A-Za-z0-9_.-]{1,100}$/;
const BRANCH = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._/-]{1,100}(?<!\/)$/;
export function getGitHubConfig(): GitHubConfig | null {
  const token = readEnv("GITHUB_TOKEN");
  const owner = readEnv("GITHUB_OWNER");
  const repo = readEnv("GITHUB_REPO");
  const branch = readEnv("GITHUB_BRANCH") ?? "main";
  if (!token || !owner || !repo) return null;
  if (!NAME.test(owner) || !NAME.test(repo) || !BRANCH.test(branch)) {
    console.error("config_error: GITHUB_OWNER / GITHUB_REPO / GITHUB_BRANCH has an invalid format");
    return null;
  }
  return { token, owner, repo, branch, apiUrl: readEnv("GITHUB_API_URL") ?? "https://api.github.com" };
}

export interface NetlifyApiConfig {
  token: string;
  siteId: string;
  apiUrl: string;
}
export function getNetlifyApiConfig(): NetlifyApiConfig | null {
  const token = readEnv("NETLIFY_API_TOKEN");
  const siteId = readEnv("NETLIFY_SITE_ID");
  if (!token || !siteId || !/^[A-Za-z0-9-]{1,64}$/.test(siteId)) return null;
  return { token, siteId, apiUrl: readEnv("NETLIFY_API_URL") ?? "https://api.netlify.com" };
}

export const DEFAULT_DEV_BUDGET_CENTS = 500; // ADR-013 proposal: $5/day for development agents

/** Daily development-agent budget in micro-USD (1 cent = 10,000 micro-USD). */
export function getDevBudgetMicroUsd(): number {
  const raw = readEnv("AI_DAILY_BUDGET_CENTS_DEV_AGENTS");
  if (raw === undefined) return DEFAULT_DEV_BUDGET_CENTS * 10_000;
  const cents = Number(raw);
  if (!Number.isInteger(cents) || cents < 0 || cents > 1_000_000) {
    console.error("config_error: AI_DAILY_BUDGET_CENTS_DEV_AGENTS is not a whole number of cents; using the default");
    return DEFAULT_DEV_BUDGET_CENTS * 10_000;
  }
  return cents * 10_000;
}

export function publicConfig() {
  const gh = getGitHubConfig();
  return {
    ai_configured: getAnthropicConfig() !== null,
    github_configured: gh !== null,
    github_target: gh ? { owner: gh.owner, repo: gh.repo, branch: gh.branch } : null,
    deploy_status_configured: getNetlifyApiConfig() !== null,
    budget_cents: Math.round(getDevBudgetMicroUsd() / 10_000),
  };
}
