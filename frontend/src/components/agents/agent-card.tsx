"use client";

import Link from "next/link";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import type { Agent } from "@/lib/types";
import { timeAgo } from "@/lib/utils";
import { AgentStatusBadge, AvailabilityBadge, MODE_LABEL } from "./agent-badges";
import { AgentIcon } from "./agent-icon";

export function AgentCard({
  agent,
  canManage,
  onToggle,
}: {
  agent: Agent;
  canManage: boolean;
  onToggle: (agent: Agent, enabled: boolean) => void;
}) {
  const planned = agent.implementation_status === "planned";
  const toggleDisabled = !canManage || planned;
  const toggleHint = planned
    ? `Available in Phase ${agent.planned_phase}. Configure it now; it can be enabled once implemented.`
    : !canManage
      ? "You need the agents:manage permission."
      : agent.is_enabled
        ? "Disable agent"
        : "Enable agent";
  return (
    <div className="group relative flex flex-col rounded-lg border bg-card p-4 shadow-xs transition-colors hover:border-primary/40" data-testid={`agent-card-${agent.key}`}>
      <div className="flex items-start gap-3">
        <AgentIcon name={agent.icon} />
        <div className="min-w-0 flex-1">
          <Link href={`/app/agents/${agent.key}`} className="font-medium after:absolute after:inset-0 hover:underline">
            {agent.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {agent.persona} · {agent.department}
          </p>
        </div>
        <Tooltip content={toggleHint}>
          <span className="relative z-10">
            <Switch
              checked={agent.is_enabled}
              disabled={toggleDisabled}
              onCheckedChange={(v) => onToggle(agent, v)}
              aria-label={`${agent.is_enabled ? "Disable" : "Enable"} ${agent.name}`}
            />
          </span>
        </Tooltip>
      </div>
      <p className="mt-3 line-clamp-2 text-[13px] text-muted-foreground">{agent.description}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <AgentStatusBadge status={agent.status} />
        <AvailabilityBadge agent={agent} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-center">
        <div>
          <dt className="text-[11px] text-muted-foreground">Done today</dt>
          <dd className="text-sm font-semibold tabular">{agent.stats.completed_today}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Pending</dt>
          <dd className="text-sm font-semibold tabular">{agent.stats.pending}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Failed</dt>
          <dd className="text-sm font-semibold tabular">{agent.stats.failed_today}</dd>
        </div>
      </dl>
      <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Mode: {MODE_LABEL[agent.automation_mode]}</span>
        <span>Last activity: {timeAgo(agent.last_activity_at)}</span>
      </div>
    </div>
  );
}
