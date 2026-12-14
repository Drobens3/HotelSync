import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// MOCKED: the console API client (no network, no Supabase).
vi.mock("../lib/supabase", () => ({ supabase: {}, isConfigured: true }));
const api = vi.hoisted(() => ({
  listAgents: vi.fn(),
  chat: vi.fn(),
  listProposals: vi.fn(),
  getProposal: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  deployStatus: vi.fn(),
}));
vi.mock("../lib/devConsole", async (orig) => ({ ...(await orig<typeof import("../lib/devConsole")>()), devConsoleApi: api }));

import AgentsConsole from "./AgentsConsole";
import { ApiError } from "../lib/devConsole";

const SHA = "abcdef0123456789".repeat(4);
const config = {
  ai_configured: true,
  github_configured: true,
  github_target: { owner: "demo-owner", repo: "HotelSync", branch: "main" },
  deploy_status_configured: false,
  budget_cents: 500,
  spent_today_micro_usd: 120_000,
  budget_micro_usd: 5_000_000,
};
const agents = [
  { id: "ui-designer-apple-liquid-glass", name: "Sable", title: "Apple-Style UI Designer", description: "UI", model_alias: "sonnet", model: "claude-sonnet-5-5", skills: [] },
  { id: "documentation-validator", name: "Echo", title: "Documentation and Link Validation Agent", description: "Docs", model_alias: "haiku", model: "claude-haiku-5-5", skills: [] },
];
const proposalRecord = (status: string, extra: Record<string, unknown> = {}) => ({
  id: "p-1", agent_id: agents[0].id, title: "Show 3 days", summary: "Owner asked", proposal_sha256: SHA, expires_at: "2026-12-15T10:00:00Z",
  status, base_commit_sha: "c".repeat(40), commit_sha: null, commit_url: null, failure_reason: null, deploy_state: null, deploy_url: null, created_at: "2026-12-14T10:00:00Z", ...extra,
});
const detail = (status: string, extra: Record<string, unknown> = {}) => ({
  proposal: proposalRecord(status, extra),
  files: [{ path: "src/components/weather/WeatherCard.tsx", action: "update", bytes: 40, base_available: true, diff: "--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-export const DAYS = 1;\n+export const DAYS = 3;\n keep\n" }],
  validation: { ok: true, problems: [] },
});

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listAgents.mockResolvedValue({ agents, config });
  api.listProposals.mockResolvedValue({ proposals: [] });
});

describe("AgentsConsole", () => {
  it("lists agents with name, title and model, and shows configuration state", async () => {
    render(<AgentsConsole />);
    const list = await screen.findByTestId("agent-list");
    expect(within(list).getByText("Sable")).toBeInTheDocument();
    expect(within(list).getByText("Apple-Style UI Designer")).toBeInTheDocument();
    expect(within(list).getByText("claude-haiku-5-5")).toBeInTheDocument();
    const status = screen.getByTestId("console-status");
    expect(status).toHaveTextContent("demo-owner/HotelSync @ main");
    expect(status).toHaveTextContent("$0.12 of $5.00");
    expect(status).toHaveTextContent("Not verifiable");
  });

  it("shows ai_not_configured clearly and disables sending", async () => {
    api.listAgents.mockResolvedValue({ agents, config: { ...config, ai_configured: false } });
    render(<AgentsConsole />);
    expect(await screen.findByText(/AI provider not configured/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
  });

  it("shows budget_exceeded returned by the server", async () => {
    api.chat.mockRejectedValue(new ApiError(429, "budget_exceeded", "($5.00 spent of $5.00)"));
    render(<AgentsConsole />);
    await userEvent.type(await screen.findByLabelText(/Message to Sable/), "hello");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(await screen.findByText(/Daily AI budget for development agents reached/)).toBeInTheDocument();
  });

  it("chat → proposal card with +/- diff; approve requires typing the hash prefix; shows the commit link", async () => {
    api.chat.mockResolvedValue({
      conversation_id: "c-1", reply: "Proposal ready. [Console: proposal p-1 stored as PENDING.]",
      proposal: { id: "p-1", title: "Show 3 days", summary: "Owner asked", proposal_sha256: SHA, expires_at: "x", status: "pending", base_commit_sha: null },
      proposal_rejected: null, usage: { input_tokens: 1, output_tokens: 1, cost_micro_usd: 10 }, budget: { spent_micro_usd: 130_000, budget_micro_usd: 5_000_000 },
    });
    api.getProposal.mockResolvedValueOnce(detail("pending"));
    render(<AgentsConsole />);
    await userEvent.type(await screen.findByLabelText(/Message to Sable/), "Show three days");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    expect(await screen.findByText("Proposal: Show 3 days")).toBeInTheDocument();
    expect(screen.getByTestId("proposal-sha")).toHaveTextContent(SHA.slice(0, 12));
    const diff = screen.getByTestId("diff");
    expect(diff).toHaveTextContent("-export const DAYS = 1;");
    expect(diff).toHaveTextContent("+export const DAYS = 3;");
    expect(within(diff).getByText("removed:", { exact: false })).toBeInTheDocument();

    const approveBtn = screen.getByRole("button", { name: /approve and commit/i });
    expect(approveBtn).toBeDisabled();
    await userEvent.type(screen.getByLabelText(`Type ${SHA.slice(0, 8)} to confirm`), "wrong123");
    expect(approveBtn).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(`Type ${SHA.slice(0, 8)} to confirm`));
    await userEvent.type(screen.getByLabelText(`Type ${SHA.slice(0, 8)} to confirm`), SHA.slice(0, 8));
    expect(approveBtn).toBeEnabled();

    api.approve.mockResolvedValue({ status: "committed", commit_sha: "d".repeat(40), commit_url: `https://github.com/demo-owner/HotelSync/commit/${"d".repeat(40)}`, branch: "main", deploy: { state: "unverified", verified: false, message: "Deploy status is not verified" } });
    api.getProposal.mockResolvedValueOnce(detail("committed", { commit_sha: "d".repeat(40), commit_url: `https://github.com/demo-owner/HotelSync/commit/${"d".repeat(40)}`, deploy_state: "unverified" }));
    await userEvent.click(approveBtn);
    expect(api.approve).toHaveBeenCalledWith("p-1", SHA);
    const result = await screen.findByTestId("commit-result");
    expect(within(result).getByRole("link", { name: /dddddddddddd/ })).toHaveAttribute("href", expect.stringContaining("github.com/demo-owner/HotelSync/commit/"));
    expect(screen.getByTestId("deploy-state")).toHaveTextContent("unverified (not verified)");
  });

  it("reject calls the API and shows the final state", async () => {
    api.listProposals.mockResolvedValue({ proposals: [proposalRecord("pending")] });
    api.getProposal.mockResolvedValueOnce(detail("pending")).mockResolvedValueOnce(detail("rejected"));
    api.reject.mockResolvedValue({ status: "rejected" });
    render(<AgentsConsole />);
    await userEvent.click(await screen.findByRole("button", { name: "Open" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect(api.reject).toHaveBeenCalledWith("p-1");
    expect(await screen.findByText("Rejected (final)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve and commit/i })).not.toBeInTheDocument();
  });

  it("approval is unavailable (with an explanation) when GitHub is not configured", async () => {
    api.listAgents.mockResolvedValue({ agents, config: { ...config, github_configured: false, github_target: null } });
    api.listProposals.mockResolvedValue({ proposals: [proposalRecord("pending")] });
    api.getProposal.mockResolvedValue(detail("pending"));
    render(<AgentsConsole />);
    await userEvent.click(await screen.findByRole("button", { name: "Open" }));
    await userEvent.type(await screen.findByLabelText(`Type ${SHA.slice(0, 8)} to confirm`), SHA.slice(0, 8));
    expect(screen.getByRole("button", { name: /approve and commit/i })).toBeDisabled();
    expect(screen.getByText(/Approval is unavailable: GitHub is not configured/)).toBeInTheDocument();
  });
});
