// Minimal GitHub REST client for the console: Git Data API atomic commit + Contents API reads.
// Sequence and headers: docs/research/github-rest-api.md, knowledge/agent-console-engineer/examples/01-mocked-atomic-commit.
// The token is sent only in the Authorization header and is never logged.
import type { GitHubConfig } from "./config.ts";

export const GITHUB_API_VERSION = "2026-03-10";
const TIMEOUT_MS = 10_000;

export class GitHubError extends Error {
  readonly status: number;
  readonly step: string;
  constructor(step: string, status: number) {
    super(`GitHub ${step} failed with HTTP ${status}`);
    this.name = "GitHubError";
    this.status = status;
    this.step = step;
  }
}

const SHA = /^[0-9a-f]{40}$/;

export class GitHubClient {
  private readonly cfg: GitHubConfig;
  constructor(cfg: GitHubConfig) {
    this.cfg = cfg;
  }

  private get repoUrl() {
    return `${this.cfg.apiUrl}/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}`;
  }

  private async call<T>(step: string, method: string, path: string, body?: unknown, okStatuses = [200, 201]): Promise<{ status: number; json: T | null }> {
    let res: Response;
    try {
      res = await fetch(this.repoUrl + path, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.cfg.token}`,
          "x-github-api-version": GITHUB_API_VERSION,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GitHubError(step, 0);
    }
    const json = (await res.json().catch(() => null)) as T | null;
    if (!okStatuses.includes(res.status)) throw new GitHubError(step, res.status);
    return { status: res.status, json };
  }

  private get branchRef() {
    return `heads/${this.cfg.branch.split("/").map(encodeURIComponent).join("/")}`;
  }

  async getHeadSha(): Promise<string> {
    const { json } = await this.call<{ object?: { sha?: string } }>("get_ref", "GET", `/git/ref/${this.branchRef}`);
    const sha = json?.object?.sha;
    if (!sha || !SHA.test(sha)) throw new GitHubError("get_ref", 502);
    return sha;
  }

  async getCommitTree(commitSha: string): Promise<string> {
    const { json } = await this.call<{ tree?: { sha?: string } }>("get_commit", "GET", `/git/commits/${commitSha}`);
    const t = json?.tree?.sha;
    if (!t || !SHA.test(t)) throw new GitHubError("get_commit", 502);
    return t;
  }

  /** File at a ref: { sha, content } or null when it does not exist. Throws for directories/large files. */
  async getFile(path: string, ref: string): Promise<{ sha: string; content: string } | null> {
    const enc = path.split("/").map(encodeURIComponent).join("/");
    const { status, json } = await this.call<{ type?: string; sha?: string; content?: string; encoding?: string }>(
      "get_contents", "GET", `/contents/${enc}?ref=${encodeURIComponent(ref)}`, undefined, [200, 404],
    );
    if (status === 404) return null;
    if (!json || json.type !== "file" || !json.sha || json.encoding !== "base64" || typeof json.content !== "string") {
      throw new GitHubError("get_contents", 422);
    }
    return { sha: json.sha, content: Buffer.from(json.content, "base64").toString("utf8") };
  }

  async createBlob(content: string): Promise<string> {
    const { json } = await this.call<{ sha?: string }>("create_blob", "POST", "/git/blobs", { content, encoding: "utf-8" });
    if (!json?.sha) throw new GitHubError("create_blob", 502);
    return json.sha;
  }

  async createTree(baseTree: string, entries: { path: string; sha: string }[]): Promise<string> {
    const { json } = await this.call<{ sha?: string }>("create_tree", "POST", "/git/trees", {
      base_tree: baseTree,
      tree: entries.map((e) => ({ path: e.path, mode: "100644", type: "blob", sha: e.sha })),
    });
    if (!json?.sha) throw new GitHubError("create_tree", 502);
    return json.sha;
  }

  async createCommit(message: string, tree: string, parent: string): Promise<{ sha: string; html_url: string | null }> {
    const { json } = await this.call<{ sha?: string; html_url?: string }>("create_commit", "POST", "/git/commits", { message, tree, parents: [parent] });
    if (!json?.sha || !SHA.test(json.sha)) throw new GitHubError("create_commit", 502);
    return { sha: json.sha, html_url: typeof json.html_url === "string" && json.html_url.startsWith("https://") ? json.html_url : null };
  }

  /** Fast-forward only. 409/422 = the branch moved or the update was refused → caller marks stale; never retried with force. */
  async updateRef(sha: string): Promise<void> {
    await this.call("update_ref", "PATCH", `/git/refs/${this.branchRef}`, { sha, force: false });
  }

  commitUrl(sha: string): string {
    return `https://github.com/${this.cfg.owner}/${this.cfg.repo}/commit/${sha}`;
  }
}
