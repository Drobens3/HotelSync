import { Badge } from "@/components/ui/badge";
import { AGENT_STATUS } from "@/lib/status";
import type { Agent } from "@/lib/types";

export function AgentStatusBadge({ status }: { status: string }) {
  const s = AGENT_STATUS[status] ?? AGENT_STATUS.disabled;
  return (
    <Badge variant={s.variant}>
      <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </Badge>
  );
}

export function AvailabilityBadge({ agent }: { agent: Pick<Agent, "implementation_status" | "planned_phase"> }) {
  if (agent.implementation_status === "available") return <Badge variant="success">Available</Badge>;
  if (agent.implementation_status === "preview") return <Badge variant="teal">Preview</Badge>;
  return <Badge variant="outline">Planned · Phase {agent.planned_phase}</Badge>;
}

export const MODE_LABEL: Record<string, string> = {
  manual: "Manual",
  assisted: "Assisted",
  autonomous: "Autonomous",
};

export const MODE_HELP: Record<string, string> = {
  manual: "Acts only when instructed.",
  assisted: "Recommends actions for human approval.",
  autonomous: "Executes authorized, low-risk tasks automatically.",
};
