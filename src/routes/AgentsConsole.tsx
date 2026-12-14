import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import clsx from "clsx";
import { Bot, ExternalLink, GitCommitHorizontal, RefreshCw, Send, ShieldCheck, TriangleAlert } from "lucide-react";
import { Alert, Button, Card, Loading, PageHeader, TextField } from "../components/ui";
import { safeHttpsUrl } from "../lib/safeUrl";
import {
  ApiError,
  devConsoleApi,
  isExecutableCodePath,
  type ConsoleConfig,
  type DeployStatus,
  type DevAgentSummary,
  type ProposalDetail,
  type ProposalRecord,
} from "../lib/devConsole";

/**
 * Development Agent Console (/agents, super_admin only — route guard is UX only; every Function re-checks the
 * role in the database). Team A development agents only: no hotel or guest data is shown or reachable here.
 */

const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
const short = (sha: string | null | undefined, n = 12) => (sha ? sha.slice(0, n) : "—");

const ERROR_TEXT: Record<string, string> = {
  ai_not_configured: "AI provider not configured. The server has no ANTHROPIC_API_KEY, so no agent can reply. Set it in Netlify (Functions scope, marked secret); see docs/AGENT_CONSOLE.md.",
  github_not_configured: "GitHub is not configured (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO). Proposals can be reviewed but not committed. Nothing was committed.",
  budget_exceeded: "Daily AI budget for development agents reached. No request was sent to Claude.",
  forbidden: "Only the platform super administrator can use this console.",
};

export function describeError(err: unknown): { code: string; text: string } {
  if (err instanceof ApiError) {
    const base = ERROR_TEXT[err.code];
    return { code: err.code, text: base ? `${base} ${err.code === "budget_exceeded" ? err.message : ""}`.trim() : err.message };
  }
  return { code: "error", text: "Something went wrong. Try again." };
}

interface ChatLine {
  role: "user" | "assistant" | "system";
  text: string;
  proposalId?: string;
  /** Server validation reasons when the agent's proposal was refused (nothing was stored). */
  rejected?: string[];
}
interface ChatState {
  conversationId?: string;
  lines: ChatLine[];
}

export default function AgentsConsole() {
  const [agents, setAgents] = useState<DevAgentSummary[] | null>(null);
  const [config, setConfig] = useState<ConsoleConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [chats, setChats] = useState<Record<string, ChatState>>({});
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);
  const [openProposal, setOpenProposal] = useState<string | null>(null);

  const refreshProposals = useCallback(async () => {
    try {
      setProposals((await devConsoleApi.listProposals()).proposals);
    } catch {
      /* the list is secondary; errors surface on the main load */
    }
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await devConsoleApi.listAgents();
      setAgents(r.agents);
      setConfig(r.config);
      setSelected((s) => s ?? r.agents[0]?.id ?? null);
      await refreshProposals();
    } catch (err) {
      setLoadError(describeError(err).text);
    }
  }, [refreshProposals]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) {
    return (
      <>
        <PageHeader title="Development Agent Console" />
        <Alert>{loadError}</Alert>
        <Button variant="secondary" className="mt-4" onClick={() => void load()}>
          Try again
        </Button>
      </>
    );
  }
  if (!agents || !config) return <Loading label="Loading development agents…" />;

  const agent = agents.find((a) => a.id === selected) ?? null;

  return (
    <>
      <PageHeader
        title="Development Agent Console"
        subtitle="Ask a development agent for a change. Agents can only propose; you review the diff and approve the exact proposal before anything is committed."
      />
      <StatusStrip config={config} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Development agents">
          <ul className="space-y-2" data-testid="agent-list">
            {agents.length === 0 && <li className="text-muted">No agents in the registry.</li>}
            {agents.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  aria-pressed={a.id === selected}
                  onClick={() => setSelected(a.id)}
                  className={clsx(
                    "flex min-h-11 w-full flex-col items-start rounded-xl border px-3 py-2 text-left",
                    a.id === selected ? "border-brand bg-brand-soft text-brand-soft-fg" : "border-line bg-surface hover:bg-surface-2",
                  )}
                >
                  <span className="font-semibold">{a.name}</span>
                  <span className="text-sm">{a.title}</span>
                  <span className="font-mono text-xs text-muted">{a.model ?? a.model_alias}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          {agent && (
            <ChatPanel
              key={agent.id}
              agent={agent}
              config={config}
              chat={chats[agent.id] ?? { lines: [] }}
              onChat={(c) => setChats((all) => ({ ...all, [agent.id]: c }))}
              onSpent={(spent) => setConfig((cfg) => (cfg ? { ...cfg, spent_today_micro_usd: spent } : cfg))}
              onProposal={(id) => {
                setOpenProposal(id);
                void refreshProposals();
              }}
            />
          )}
          {openProposal && <ProposalPanel key={openProposal} id={openProposal} config={config} onChanged={() => void refreshProposals()} />}
          <ProposalList proposals={proposals} agents={agents} onOpen={setOpenProposal} onRefresh={() => void refreshProposals()} />
        </div>
      </div>
    </>
  );
}

const AI_OFF_TEXT: Record<string, string> = {
  live_ai_disabled:
    "Live AI is switched off to avoid any cost (owner decision). Nothing is sent to Claude until the owner sets AI_LIVE_ENABLED=true in Netlify, together with ANTHROPIC_API_KEY and AI_USAGE_SIGNING_SECRET; see docs/AGENT_CONSOLE.md.",
  missing_signing_secret:
    "Live AI is not fully configured: AI_USAGE_SIGNING_SECRET (at least 32 characters, also stored in Supabase Vault) is missing, so usage could not be recorded and no agent can reply; see docs/AGENT_CONSOLE.md.",
};

function aiOffText(config: ConsoleConfig): string {
  return (config.ai_disabled_reason && AI_OFF_TEXT[config.ai_disabled_reason]) || ERROR_TEXT.ai_not_configured;
}

function StatusStrip({ config }: { config: ConsoleConfig }) {
  const items = [
    {
      label: "AI provider",
      ok: config.ai_configured,
      text: config.ai_configured ? "Configured" : config.ai_disabled_reason === "live_ai_disabled" ? "Switched off" : "Not configured",
    },
    {
      label: "GitHub commits",
      ok: config.github_configured,
      text: config.github_target ? `${config.github_target.owner}/${config.github_target.repo} @ ${config.github_target.branch}` : "Not configured",
    },
    { label: "Deploy status", ok: config.deploy_status_configured, text: config.deploy_status_configured ? "Verified via Netlify API" : "Not verifiable (no Netlify API token)" },
    { label: "AI budget today", ok: config.spent_today_micro_usd < config.budget_micro_usd, text: `${usd(config.spent_today_micro_usd)} of ${usd(config.budget_micro_usd)}` },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="console-status">
        {items.map((i) => (
          <div key={i.label} className="rounded-xl border border-line bg-surface px-4 py-3">
            <dt className="text-sm text-muted">{i.label}</dt>
            <dd className="font-medium">
              <span aria-hidden="true">{i.ok ? "● " : "○ "}</span>
              {i.text}
            </dd>
          </div>
        ))}
      </dl>
      {!config.ai_configured && <Alert tone="warn">{aiOffText(config)}</Alert>}
      {!config.github_configured && <Alert tone="warn">{ERROR_TEXT.github_not_configured}</Alert>}
    </div>
  );
}

function ChatPanel({
  agent,
  config,
  chat,
  onChat,
  onSpent,
  onProposal,
}: {
  agent: DevAgentSummary;
  config: ConsoleConfig;
  chat: ChatState;
  onChat(c: ChatState): void;
  onSpent(micro: number): void;
  onProposal(id: string): void;
}) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    const lines: ChatLine[] = [...chat.lines, { role: "user", text }];
    onChat({ ...chat, lines });
    try {
      const r = await devConsoleApi.chat(agent.id, text, chat.conversationId);
      const next: ChatLine[] = [...lines, { role: "assistant", text: r.reply, proposalId: r.proposal?.id, rejected: r.proposal_rejected?.reasons }];
      onChat({ conversationId: r.conversation_id, lines: next });
      onSpent(r.budget.spent_micro_usd);
      setMessage("");
      if (r.proposal) onProposal(r.proposal.id);
    } catch (err) {
      setError(describeError(err).text);
      onChat({ ...chat, lines });
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Bot className="size-5" aria-hidden="true" />
        {agent.name} · {agent.title}
      </h2>
      <p className="mt-1 text-sm text-muted">{agent.description}</p>
      <ol className="mt-4 space-y-3" aria-live="polite" data-testid="chat-log">
        {chat.lines.length === 0 && <li className="text-sm text-muted">No messages yet. Describe the change you want.</li>}
        {chat.lines.map((l, i) => (
          <li key={i} className={clsx("whitespace-pre-wrap rounded-xl px-3 py-2 text-sm", l.role === "user" ? "bg-surface-2" : "border border-line")}>
            <span className="block text-xs font-semibold text-muted">{l.role === "user" ? "You" : agent.name}</span>
            {l.text}
            {l.rejected && l.rejected.length > 0 && <RefusedReasons className="mt-2" reasons={l.rejected} intro="Proposal refused by server validation. Nothing was stored or committed." />}
          </li>
        ))}
      </ol>
      {error && (
        <Alert className="mt-3" tone="error">
          {error}
        </Alert>
      )}
      <form className="mt-4 space-y-2" onSubmit={(e) => void submit(e)}>
        <label htmlFor={inputId} className="block text-sm font-medium">
          Message to {agent.name}
        </label>
        <textarea
          id={inputId}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={8000}
          rows={3}
          disabled={!config.ai_configured}
          className="w-full rounded-xl border border-control bg-surface px-3 py-2 text-base text-fg"
          placeholder="e.g. Add a feature about offline mode to public/content/landing-features.json"
        />
        <Button type="submit" loading={sending} disabled={!config.ai_configured || message.trim() === ""}>
          <Send className="size-4" aria-hidden="true" />
          Send
        </Button>
        {!config.ai_configured && <p className="text-sm text-muted">Sending is unavailable while live AI is off or not configured.</p>}
      </form>
    </Card>
  );
}

export function DiffView({ diff }: { diff: string }) {
  if (!diff) return <p className="text-sm text-muted">No textual change.</p>;
  const lines = diff.replace(/\n$/, "").split("\n");
  return (
    <pre className="max-h-96 overflow-auto rounded-xl border border-line bg-surface-2 p-3 font-mono text-xs leading-5" data-testid="diff">
      {lines.map((l, i) => {
        const kind = l.startsWith("+++") || l.startsWith("---") ? "meta" : l.startsWith("@@") ? "hunk" : l[0] === "+" ? "add" : l[0] === "-" ? "del" : "ctx";
        return (
          <span
            key={i}
            className={clsx("block whitespace-pre", kind === "add" && "bg-success-bg text-success-fg", kind === "del" && "bg-danger-bg text-danger-fg", (kind === "meta" || kind === "hunk") && "text-muted")}
          >
            {kind === "add" && <span className="sr-only">added: </span>}
            {kind === "del" && <span className="sr-only">removed: </span>}
            {l}
          </span>
        );
      })}
    </pre>
  );
}

/** Server validation failures, one reason per line (each reason names the file and, for content, the line). */
export function RefusedReasons({ reasons, intro, className }: { reasons: string[]; intro: string; className?: string }) {
  return (
    <div role="alert" className={clsx("whitespace-normal rounded-xl border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-fg", className)} data-testid="proposal-refused">
      <p className="font-semibold">{intro}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {reasons.map((r, i) => (
          <li key={i} className="break-words">
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Shown on proposals that change files bundled into the app (.ts/.tsx): they run with the user's session. */
export function ExecutableCodeBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-warn-bg px-3 py-1 text-sm font-semibold text-warn-fg" data-testid="executable-badge">
      <TriangleAlert className="size-4" aria-hidden="true" />
      Contains executable code — review carefully
    </span>
  );
}

const STATUS_TEXT: Record<string, string> = {
  pending: "Pending review",
  approved: "Approved — committing",
  rejected: "Rejected (final)",
  committed: "Committed",
  failed: "Failed — nothing committed",
  stale: "Stale — nothing committed",
  expired: "Expired",
};

function ProposalPanel({ id, config, onChanged }: { id: string; config: ConsoleConfig; onChanged(): void }) {
  const [detail, setDetail] = useState<ProposalDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | "deploy" | null>(null);
  const [deploy, setDeploy] = useState<DeployStatus | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetail(await devConsoleApi.getProposal(id));
    } catch (err) {
      setError(describeError(err).text);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Alert>{error}</Alert>;
  if (!detail) return <Loading label="Loading proposal…" />;
  const p = detail.proposal;
  const sha = p.proposal_sha256;
  const confirmCode = sha.slice(0, 8);
  const canApprove = p.status === "pending" && config.github_configured && detail.validation.ok && confirm.trim().toLowerCase() === confirmCode;
  const isCode = (f: { path: string; executable_code?: boolean }) => f.executable_code ?? isExecutableCodePath(f.path);
  const hasCode = detail.files.some(isCode);

  async function approve() {
    setBusy("approve");
    setActionError(null);
    try {
      const r = await devConsoleApi.approve(id, sha);
      setDeploy({ state: r.deploy.state, verified: r.deploy.verified, message: r.deploy.message, deploy_url: null });
    } catch (err) {
      setActionError(describeError(err).text);
    } finally {
      setBusy(null);
      setConfirm("");
      await load();
      onChanged();
    }
  }
  async function reject() {
    setBusy("reject");
    setActionError(null);
    try {
      await devConsoleApi.reject(id);
    } catch (err) {
      setActionError(describeError(err).text);
    } finally {
      setBusy(null);
      await load();
      onChanged();
    }
  }
  async function checkDeploy() {
    setBusy("deploy");
    try {
      setDeploy(await devConsoleApi.deployStatus(id));
    } catch (err) {
      setActionError(describeError(err).text);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Proposal: {p.title}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm">{p.summary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasCode && <ExecutableCodeBadge />}
          <span className="rounded-full border border-line px-3 py-1 text-sm font-medium" data-testid="proposal-status">
            {STATUS_TEXT[p.status] ?? p.status}
          </span>
        </div>
      </div>
      {hasCode && (
        <p className="mt-2 text-sm" data-testid="executable-note">
          This proposal changes TypeScript/TSX that is bundled into HotelSync and runs in the browser with the signed-in user&rsquo;s session.
          Server checks refuse known-dangerous patterns (network calls, storage and cookie access, script injection, external URLs,
          imports outside the allowed folders), but they are not a sandbox: read every added line before approving.
        </p>
      )}
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-muted">SHA-256: </dt>
          <dd className="inline font-mono" data-testid="proposal-sha">
            {short(sha)}…
          </dd>
        </div>
        <div>
          <dt className="inline text-muted">Base commit: </dt>
          <dd className="inline font-mono">{short(p.base_commit_sha)}</dd>
        </div>
        <div>
          <dt className="inline text-muted">Agent: </dt>
          <dd className="inline">{p.agent_id}</dd>
        </div>
        <div>
          <dt className="inline text-muted">Expires: </dt>
          <dd className="inline">{new Date(p.expires_at).toLocaleString()}</dd>
        </div>
      </dl>
      {p.failure_reason && (
        <Alert className="mt-3" tone="warn">
          {p.failure_reason}
        </Alert>
      )}
      {!detail.validation.ok && (
        <RefusedReasons className="mt-3" intro="This proposal fails server validation and cannot be approved:" reasons={detail.validation.problems} />
      )}

      <h3 className="mt-4 font-semibold">Files ({detail.files.length})</h3>
      <ul className="mt-2 space-y-4">
        {detail.files.map((f) => (
          <li key={f.path}>
            <p className="mb-1 font-mono text-sm">
              {f.action === "create" ? "Create" : "Update"} {f.path} <span className="text-muted">({f.bytes} bytes)</span>
              {isCode(f) && <span className="ml-2 font-sans font-semibold text-warn-fg">· Executable code</span>}
            </p>
            {!f.base_available && <p className="mb-1 text-sm text-muted">Current file content was not available; the diff is shown against an empty file.</p>}
            <DiffView diff={f.diff} />
          </li>
        ))}
      </ul>

      {p.status === "pending" && (
        <div className="mt-5 space-y-3 rounded-xl border border-line p-4">
          <p className="text-sm">
            Approving commits exactly these files to{" "}
            <strong>{config.github_target ? `${config.github_target.owner}/${config.github_target.repo}@${config.github_target.branch}` : "the configured branch"}</strong>{" "}
            as one fast-forward commit. The approval is single-use and bound to hash <span className="font-mono">{confirmCode}</span>.
          </p>
          <TextField
            label={`Type ${confirmCode} to confirm`}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void approve()} disabled={!canApprove} loading={busy === "approve"}>
              <ShieldCheck className="size-4" aria-hidden="true" />
              Approve and commit
            </Button>
            <Button variant="secondary" onClick={() => void reject()} loading={busy === "reject"}>
              Reject
            </Button>
          </div>
          {!config.github_configured && <p className="text-sm text-muted">Approval is unavailable: GitHub is not configured on the server.</p>}
        </div>
      )}
      {actionError && (
        <Alert className="mt-3">
          {actionError}
        </Alert>
      )}

      {p.status === "committed" && p.commit_sha && (
        <div className="mt-5 space-y-3" data-testid="commit-result">
          <p className="flex flex-wrap items-center gap-2">
            <GitCommitHorizontal className="size-5" aria-hidden="true" />
            Committed{" "}
            {safeHttpsUrl(p.commit_url) ? (
              <a href={safeHttpsUrl(p.commit_url)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-mono text-link underline">
                {short(p.commit_sha)}
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(opens GitHub in a new tab)</span>
              </a>
            ) : (
              <span className="font-mono">{short(p.commit_sha)}</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void checkDeploy()} loading={busy === "deploy"}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Check deploy status
            </Button>
            <span className="text-sm" data-testid="deploy-state">
              Deploy: {deploy?.state ?? p.deploy_state ?? "unknown"}
              {deploy && !deploy.verified ? " (not verified)" : ""}
            </span>
          </div>
          {deploy && <p className="text-sm text-muted">{deploy.message}</p>}
          {safeHttpsUrl(deploy?.deploy_url) && (
            <a href={safeHttpsUrl(deploy?.deploy_url)} target="_blank" rel="noreferrer noopener" className="text-sm text-link underline">
              Open deploy
            </a>
          )}
        </div>
      )}
    </Card>
  );
}

function ProposalList({ proposals, agents, onOpen, onRefresh }: { proposals: ProposalRecord[]; agents: DevAgentSummary[]; onOpen(id: string): void; onRefresh(): void }) {
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Recent proposals</h2>
        <Button variant="ghost" onClick={onRefresh}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>
      {proposals.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No proposals yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {proposals.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-medium">{p.title}</span>{" "}
                <span className="text-sm text-muted">
                  · {nameOf(p.agent_id)} · {STATUS_TEXT[p.status] ?? p.status} · <span className="font-mono">{short(p.proposal_sha256, 8)}</span>
                </span>
              </span>
              <Button variant="secondary" onClick={() => onOpen(p.id)}>
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
