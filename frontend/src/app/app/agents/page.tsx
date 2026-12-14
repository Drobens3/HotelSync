"use client";

import { OctagonX } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AgentCard } from "@/components/agents/agent-card";
import { EmergencyStopButton } from "@/components/agents/emergency-stop";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { api, propertyFetcher } from "@/lib/api";
import { usePropertyKey, useSession } from "@/lib/session";
import type { Agent } from "@/lib/types";

interface AgentList {
  emergency_stop: boolean;
  can_manage: boolean;
  agents: Agent[];
}

export default function AgentsPage() {
  const { data, error, mutate } = useSWR<AgentList>(usePropertyKey("/agents"), propertyFetcher as never);
  const { propertyId } = useSession();
  const [query, setQuery] = useState("");

  const agents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.agents ?? []).filter((a) => !q || `${a.name} ${a.department} ${a.persona}`.toLowerCase().includes(q));
  }, [data, query]);

  const onToggle = async (agent: Agent, enabled: boolean) => {
    try {
      await api(`/agents/${agent.key}`, { method: "PATCH", body: { is_enabled: enabled }, property: propertyId! });
      toast.success(`${agent.name} ${enabled ? "enabled" : "disabled"}`);
      mutate();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const enabled = data?.agents.filter((a) => a.is_enabled).length ?? 0;

  return (
    <div>
      <PageHeader
        title="AI Agent Control Center"
        description="Configure, monitor and control the 15 HotelSync agents for this property."
        actions={data && <EmergencyStopButton paused={data.emergency_stop} canManage={data.can_manage} onChange={() => mutate()} />}
      />
      {data?.emergency_stop && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <OctagonX className="size-4 text-destructive" /> Emergency stop is active. No agent can execute tasks at this property.
        </div>
      )}
      <div className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
        <strong className="font-medium text-foreground">Phase 1 status:</strong> all agents are defined with their roles, tools and
        permissions, and you can pre-configure automation modes and tool approvals. No agent executes actions yet — the agent
        runtime and the first six agents ship in Phase 3. Agents cannot be enabled until they are implemented.
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter agents…" className="max-w-xs" aria-label="Filter agents" />
        {data && (
          <div className="flex gap-2 text-xs">
            <Badge variant="secondary">{data.agents.length} agents</Badge>
            <Badge variant="secondary">{enabled} enabled</Badge>
          </div>
        )}
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-60" />
          ))}
        </div>
      ) : agents.length === 0 ? (
        <EmptyState title="No agents match your filter" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((a) => (
            <AgentCard key={a.key} agent={a} canManage={data.can_manage} onToggle={onToggle} />
          ))}
        </div>
      )}
    </div>
  );
}
