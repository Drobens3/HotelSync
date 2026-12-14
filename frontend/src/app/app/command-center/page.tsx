"use client";

import { ArrowRight, MessageSquare, Network, OctagonX, Sparkles } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { AgentStatusBadge } from "@/components/agents/agent-badges";
import { AgentIcon } from "@/components/agents/agent-icon";
import { EmergencyStopButton } from "@/components/agents/emergency-stop";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { propertyFetcher } from "@/lib/api";
import { usePropertyKey } from "@/lib/session";
import type { Agent } from "@/lib/types";

interface AgentList {
  emergency_stop: boolean;
  can_manage: boolean;
  agents: Agent[];
}

const EXAMPLES = [
  "Prepare room 305 for a guest arriving at 3 PM.",
  "Which arrivals today still have no room assigned?",
  "Summarize yesterday's revenue and occupancy.",
];

export default function CommandCenterPage() {
  const { data, error, mutate } = useSWR<AgentList>(usePropertyKey("/agents"), propertyFetcher as never);
  const management = data?.agents.find((a) => a.key === "management");
  const specialists = data?.agents.filter((a) => a.key !== "management") ?? [];
  const byPhase = (phase: number) => specialists.filter((a) => a.planned_phase === phase);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Command Center"
        description="One place to talk to the Management Agent, see how work flows between agents, and stop everything if needed."
        actions={data && <EmergencyStopButton paused={data.emergency_stop} canManage={data.can_manage} onChange={() => mutate()} />}
      />
      {error && <ErrorState message={error.message} onRetry={() => mutate()} />}
      {data?.emergency_stop && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <OctagonX className="size-4 text-destructive" /> Emergency stop is active for this property.
        </div>
      )}

      <Card id="assistant">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" /> Global assistant · Management Agent
            </CardTitle>
            <CardDescription>
              Ask in plain language; Atlas verifies data, delegates to specialist agents and asks you before anything sensitive.
            </CardDescription>
          </div>
          {management && <AgentStatusBadge status={management.status} />}
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed p-5 text-center">
            <MessageSquare className="mx-auto mb-2 size-5 text-muted-foreground" />
            <p className="text-sm font-medium">The assistant opens in Phase 3</p>
            <p className="mx-auto mt-1 max-w-lg text-xs text-muted-foreground">
              Until then nothing you type here would be executed, so the input is disabled. Hotel operations keep working
              manually at all times, including when the AI provider is unavailable.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((e) => (
                <span key={e} className="rounded-full border px-3 py-1 text-xs text-muted-foreground">
                  {e}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Input disabled placeholder="Ask the Management Agent…" aria-label="Ask the Management Agent (available in Phase 3)" />
            <Button disabled>Send</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Network className="size-4" /> Agent network and roadmap
            </CardTitle>
            <CardDescription>The Management Agent orchestrates 14 specialists. Release phase is shown for each.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {!data ? (
            <Skeleton className="h-48" />
          ) : (
            <div className="space-y-5">
              {management && (
                <Link href="/app/agents/management" className="flex items-center gap-3 rounded-lg border bg-accent/40 p-3 hover:border-primary/40">
                  <AgentIcon name={management.icon} />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{management.name}</p>
                    <p className="text-xs text-muted-foreground">Orchestrator · Phase {management.planned_phase}</p>
                  </div>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </Link>
              )}
              {[3, 5].map((phase) => (
                <div key={phase}>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                    Phase {phase} <Badge variant="secondary">{byPhase(phase).length} agents</Badge>
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {byPhase(phase).map((a) => (
                      <Link key={a.key} href={`/app/agents/${a.key}`} className="flex items-center gap-2.5 rounded-lg border p-2.5 hover:border-primary/40">
                        <AgentIcon name={a.icon} className="size-8" />
                        <div className="min-w-0">
                          <p className="truncate text-sm">{a.name}</p>
                          <p className="text-[11px] text-muted-foreground">{a.department}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
