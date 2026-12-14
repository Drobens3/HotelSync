import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth";
import { hotelAgentsApi, HotelAgentsError, type HotelAgent, type HotelAgentList, type HotelProposal } from "../lib/hotelAgents";
import { Alert, Button, Card, Loading, PageHeader } from "../components/ui";
import { ProposalArgs } from "../components/ProposalArgs";

/**
 * Hotel operations agents (Team B). Claude runs server-side only. Read tools run directly;
 * write tools only create proposals, which an authorized staff member approves by the exact
 * argument hash (single use, expires). Guest text is sent as untrusted data, never instructions.
 */

interface Turn {
  role: "user" | "agent";
  text: string;
}

function errText(e: unknown) {
  if (e instanceof HotelAgentsError) {
    if (e.code === "ai_not_configured") return e.message || "AI is switched off on this deployment. Nothing was sent and nothing was charged.";
    if (e.status === 429) return "Today's AI budget for hotel agents is used up. Agents are paused until tomorrow (UTC).";
    return e.message;
  }
  return "Something went wrong. Try again.";
}

/** Older responses without can_reject fall back to can_approve (every eligible approver may also reject). */
const canRejectProposal = (p: HotelProposal) => p.can_reject ?? !!p.can_approve;

function ProposalCard({ p, onDone, orgId, propertyId, role, me }: { p: HotelProposal; onDone: () => void; orgId: string; propertyId: string; role: string | null | undefined; me: string | null }) {
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (kind: "approve" | "reject") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "approve") await hotelAgentsApi.approve(p.id, p.args_sha256);
      else await hotelAgentsApi.reject(p.id);
      onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const pending = p.status === "pending";
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold"><span className="sr-only">Summary: </span>{p.summary}</p>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium">{p.status}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        Tool <code>{p.tool}</code> · proposed by {p.agent_id} · hash <code>{p.args_sha256.slice(0, 12)}…</code>
      </p>
      <ProposalArgs args={p.args} orgId={orgId} propertyId={propertyId} role={role} me={me} />
      {error && <Alert className="mt-2">{error}</Alert>}
      {pending && (p.can_approve || canRejectProposal(p)) && (
        <div className="mt-3 flex gap-2">
          {p.can_approve && (
            <Button onClick={() => act("approve")} loading={busy === "approve"} disabled={!!busy}>
              Approve
            </Button>
          )}
          {canRejectProposal(p) && (
            <Button variant="secondary" onClick={() => act("reject")} loading={busy === "reject"} disabled={!!busy}>
              Reject
            </Button>
          )}
        </div>
      )}
      {pending && !p.can_approve && <p className="mt-2 text-sm text-muted">Waiting for a staff member with the right role ({(p.approver_roles ?? []).join(", ") || "manager"}).</p>}
    </li>
  );
}

export default function HotelAgents() {
  const { selectedOrg, selectedProperty, user } = useAuth();
  const orgId = selectedOrg?.organization_id;
  const [list, setList] = useState<HotelAgentList | null>(null);
  const [proposals, setProposals] = useState<HotelProposal[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [agent, setAgent] = useState<HotelAgent | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [message, setMessage] = useState("");
  const [guestMessage, setGuestMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const refreshProposals = useCallback(async () => {
    if (!orgId) return;
    try {
      setProposals((await hotelAgentsApi.proposals(orgId)).proposals);
    } catch (e) {
      setLoadError(errText(e));
    }
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    let live = true;
    hotelAgentsApi
      .list(orgId)
      .then((l) => live && setList(l))
      .catch((e) => live && setLoadError(errText(e)));
    void refreshProposals();
    return () => {
      live = false;
    };
  }, [orgId, refreshProposals]);

  const pick = (a: HotelAgent) => {
    setAgent(a);
    setTurns([]);
    setConversationId(undefined);
    setChatError(null);
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!agent || !orgId || !selectedProperty || !message.trim()) return;
    const text = message.trim();
    setSending(true);
    setChatError(null);
    setTurns((t) => [...t, { role: "user", text }]);
    setMessage("");
    try {
      const r = await hotelAgentsApi.chat({
        organization_id: orgId,
        property_id: selectedProperty.id,
        agent_id: agent.id,
        message: text,
        ...(conversationId ? { conversation_id: conversationId } : {}),
        ...(guestMessage.trim() ? { guest_message: guestMessage.trim() } : {}),
      });
      setConversationId(r.conversation_id);
      setTurns((t) => [...t, { role: "agent", text: r.reply || "(no reply)" }]);
      setGuestMessage("");
      if (r.proposals.length) await refreshProposals();
    } catch (err) {
      setChatError(errText(err));
    } finally {
      setSending(false);
    }
  };

  if (!selectedOrg || !selectedProperty) return <Alert tone="info">Choose a hotel and property first.</Alert>;
  if (loadError && !list) return <Alert>{loadError}</Alert>;
  if (!list) return <Loading label="Loading hotel agents…" />;

  const chatDisabled = !list.ai_configured || list.budget_exceeded;

  return (
    <div className="space-y-6">
      <PageHeader title="Hotel Agents" subtitle={`AI staff for ${selectedProperty.name}. Changes always need human approval.`} />
      {!list.ai_configured && (
        <Alert tone="warn">
          {list.ai_disabled_reason === "live_ai_disabled" || !list.ai_disabled_reason
            ? "Live AI is switched off to avoid any cost. Agents and pending proposals are shown, but chat stays off until the owner turns it on (AI_LIVE_ENABLED in Netlify)."
            : "AI is not fully configured on this deployment yet (the owner sets the Claude API key and the usage signing secret in Netlify). Chat is off."}
        </Alert>
      )}
      {list.budget_exceeded && <Alert tone="warn">Today's AI budget for hotel agents is used up. Chat resumes tomorrow (UTC).</Alert>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Agents for your role ({list.role})</h2>
          <ul className="space-y-2">
            {list.agents.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => pick(a)}
                  aria-pressed={agent?.id === a.id}
                  className="min-h-11 w-full rounded-xl border border-line px-3 py-2 text-left hover:bg-surface-2 aria-pressed:border-brand aria-pressed:bg-surface-2"
                >
                  <span className="block font-semibold">
                    {a.name} · {a.title}
                  </span>
                  <span className="block text-sm text-muted">{a.purpose}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.unavailable_agents.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted">{list.unavailable_agents.length} agents not available to your role</summary>
              <ul className="mt-2 space-y-1">
                {list.unavailable_agents.map((u) => (
                  <li key={u.id}>
                    {u.name} · {u.title}: <span className="text-muted">{u.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>

        <Card>
          {!agent ? (
            <p className="text-muted">Pick an agent to start a conversation.</p>
          ) : (
            <>
              <h2 className="text-lg font-semibold">
                {agent.name} · {agent.title}
              </h2>
              <p className="mb-3 text-sm text-muted">
                Tools: {agent.tools.map((t) => `${t.name}${t.requires_approval ? " (approval)" : ""}`).join(", ") || "none"}
              </p>
              <ol aria-live="polite" className="mb-3 max-h-96 space-y-2 overflow-auto">
                {turns.map((t, i) => (
                  <li key={i} className={t.role === "user" ? "ml-8 rounded-xl bg-surface-2 p-3" : "mr-8 rounded-xl border border-line p-3"}>
                    <span className="sr-only">{t.role === "user" ? "You: " : `${agent.name}: `}</span>
                    <p className="whitespace-pre-wrap">{t.text}</p>
                  </li>
                ))}
              </ol>
              {chatError && <Alert className="mb-3">{chatError}</Alert>}
              <form onSubmit={send} className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="ha-msg" className="block text-sm font-medium">
                    Your request
                  </label>
                  <textarea id="ha-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={4000} className="w-full rounded-xl border border-control bg-surface p-3" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ha-guest" className="block text-sm font-medium">
                    Guest message (optional, treated as untrusted data)
                  </label>
                  <textarea id="ha-guest" value={guestMessage} onChange={(e) => setGuestMessage(e.target.value)} rows={2} maxLength={4000} className="w-full rounded-xl border border-control bg-surface p-3" />
                </div>
                <Button type="submit" loading={sending} disabled={chatDisabled || !message.trim()}>
                  Send
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Proposals awaiting approval</h2>
          <Button variant="secondary" onClick={() => void refreshProposals()}>
            Refresh
          </Button>
        </div>
        {proposals.length === 0 ? (
          <p className="text-muted">No proposals yet.</p>
        ) : (
          <ul className="space-y-3">
            {proposals.map((p) => (
              <ProposalCard key={p.id} p={p} onDone={() => void refreshProposals()} orgId={selectedOrg.organization_id} propertyId={selectedProperty.id} role={selectedOrg.role} me={user?.id ?? null} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
