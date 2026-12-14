"use client";

import { ArrowLeft, Bot, ClipboardList, Lock, MessageSquare, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { AgentStatusBadge, AvailabilityBadge, MODE_HELP, MODE_LABEL } from "@/components/agents/agent-badges";
import { AgentIcon } from "@/components/agents/agent-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { api, propertyFetcher } from "@/lib/api";
import { usePropertyKey, useSession } from "@/lib/session";
import { RISK } from "@/lib/status";
import type { AgentDetail, AgentTask, AutomationMode } from "@/lib/types";
import { formatDateTime, formatMoney, formatNumber, formatPercent, titleCase } from "@/lib/utils";

function TaskList({ tasks, empty }: { tasks: AgentTask[]; empty: string }) {
  if (!tasks.length) return <EmptyState icon={ClipboardList} title={empty} />;
  return (
    <Table>
      <THead>
        <TR>
          <TH>Task</TH>
          <TH>Status</TH>
          <TH>Created</TH>
          <TH>Completed</TH>
        </TR>
      </THead>
      <TBody>
        {tasks.map((t) => (
          <TR key={t.id}>
            <TD>
              {t.title} {t.is_simulated && <Badge variant="warning">Simulated</Badge>}
              {t.error && <p className="text-xs text-destructive">{t.error}</p>}
            </TD>
            <TD>
              <Badge variant="secondary">{titleCase(t.status)}</Badge>
            </TD>
            <TD className="text-xs text-muted-foreground">{formatDateTime(t.created_at)}</TD>
            <TD className="text-xs text-muted-foreground">{formatDateTime(t.completed_at)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function ConfigurationForm({ agent, onSaved }: { agent: AgentDetail; onSaved: () => void }) {
  const { propertyId } = useSession();
  const [mode, setMode] = useState<AutomationMode>(agent.automation_mode);
  const [cfg, setCfg] = useState(agent.configuration);
  const [saving, setSaving] = useState(false);
  const disabled = !agent.can_manage;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`/agents/${agent.key}`, {
        method: "PATCH",
        property: propertyId!,
        body: { automation_mode: mode, ...cfg, custom_instructions: cfg.custom_instructions || null },
      });
      toast.success("Configuration saved");
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const num = (key: keyof typeof cfg) => ({
    type: "number",
    min: 0,
    value: String(cfg[key] ?? ""),
    disabled,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setCfg({ ...cfg, [key]: Number(e.target.value) }),
  });

  return (
    <form onSubmit={save} className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Automation</CardTitle>
            <CardDescription>
              {agent.implementation_status === "planned"
                ? "Saved now, takes effect when the agent becomes available."
                : "Applies to new tasks immediately."}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Label htmlFor="mode">Automation mode</Label>
          <Select value={mode} onValueChange={(v) => setMode(v as AutomationMode)} disabled={disabled}>
            <SelectTrigger id="mode" aria-label="Automation mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["manual", "assisted", "autonomous"] as const).map((m) => (
                <SelectItem key={m} value={m}>
                  {MODE_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{MODE_HELP[mode]}</p>
          <p className="text-xs text-muted-foreground">
            Whatever the mode, high-risk tools (refunds, adjustments, exports, permission changes…) always require human
            approval, and the backend re-validates every action.
          </p>
          <div className="space-y-1.5 pt-2">
            <Label htmlFor="instructions">Property-specific instructions</Label>
            <Textarea
              id="instructions"
              maxLength={4000}
              disabled={disabled}
              value={cfg.custom_instructions ?? ""}
              onChange={(e) => setCfg({ ...cfg, custom_instructions: e.target.value })}
              placeholder="e.g. Always offer a late checkout to Platinum members when available."
            />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Execution budgets and limits</CardTitle>
            <CardDescription>Hard limits enforced by the agent runtime.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="tasks">Max tasks per day</Label>
            <Input id="tasks" {...num("max_tasks_per_day")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tokens">Max tokens per day</Label>
            <Input id="tokens" {...num("max_tokens_per_day")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cost">Max cost per day (cents)</Label>
            <Input id="cost" {...num("max_cost_per_day_minor")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="timeout">Execution timeout (s)</Label>
            <Input id="timeout" {...num("execution_timeout_seconds")} min={5} max={900} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="retries">Max retries</Label>
            <Input id="retries" {...num("max_retries")} max={10} />
          </div>
        </CardContent>
      </Card>
      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" disabled={disabled || saving}>
          {saving ? "Saving…" : "Save configuration"}
        </Button>
      </div>
    </form>
  );
}

function ToolPermissions({ agent, onSaved }: { agent: AgentDetail; onSaved: () => void }) {
  const { propertyId } = useSession();
  const update = async (tool: string, body: Record<string, boolean>) => {
    try {
      await api(`/agents/${agent.key}/tools/${tool}`, { method: "PATCH", body, property: propertyId! });
      toast.success("Tool permission updated");
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Tool permissions</CardTitle>
          <CardDescription>
            The backend checks these grants before any tool runs. Tools outside this list can never be granted to this agent.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-2">
        <Table>
          <THead>
            <TR>
              <TH>Tool</TH>
              <TH>Risk</TH>
              <TH className="text-center">Allowed</TH>
              <TH className="text-center">Requires approval</TH>
            </TR>
          </THead>
          <TBody>
            {agent.tools.map((t) => (
              <TR key={t.key}>
                <TD>
                  <p className="font-mono text-xs">{t.key}</p>
                  <p className="text-xs text-muted-foreground">{t.description}</p>
                </TD>
                <TD>
                  <Badge variant={RISK[t.risk]}>{titleCase(t.risk)}</Badge>
                </TD>
                <TD className="text-center">
                  <Switch
                    checked={t.is_allowed}
                    disabled={!agent.can_manage}
                    onCheckedChange={(v) => update(t.key, { is_allowed: v })}
                    aria-label={`Allow ${t.key}`}
                  />
                </TD>
                <TD className="text-center">
                  {t.approval_locked ? (
                    <Tooltip content="High-risk tools always require human approval">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3.5" /> Always
                      </span>
                    </Tooltip>
                  ) : (
                    <Switch
                      checked={t.requires_approval}
                      disabled={!agent.can_manage}
                      onCheckedChange={(v) => update(t.key, { requires_approval: v })}
                      aria-label={`Require approval for ${t.key}`}
                    />
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default function AgentDetailPage() {
  const { key } = useParams<{ key: string }>();
  const { data: agent, error, mutate } = useSWR<AgentDetail>(usePropertyKey(`/agents/${key}`), propertyFetcher as never);

  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!agent)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );

  const planned = agent.implementation_status === "planned";

  return (
    <div>
      <Link href="/app/agents" className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> All agents
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
        <AgentIcon name={agent.icon} className="size-12" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{agent.name}</h1>
            <AgentStatusBadge status={agent.status} />
            <AvailabilityBadge agent={agent} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {agent.persona} · {agent.department} · {MODE_LABEL[agent.automation_mode]} mode
          </p>
          <p className="mt-2 max-w-3xl text-sm">{agent.description}</p>
        </div>
      </div>

      {planned && (
        <div className="mb-5 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-sm">
          <strong className="font-medium">Planned for Phase {agent.planned_phase}.</strong> This agent cannot chat or execute
          tasks yet. Its definition, tools and your configuration below are real and stored; they take effect when the agent
          is released.
        </div>
      )}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="configuration">Configuration</TabsTrigger>
          <TabsTrigger value="tools">Tool permissions</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Responsibilities</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm">
                {agent.responsibilities.map((r) => (
                  <li key={r} className="flex gap-2">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal" /> {r}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>System prompt</CardTitle>
                <CardDescription>Versioned in code and reviewed; property instructions are appended at runtime.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{agent.system_prompt}</pre>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="chat">
          <Card>
            <CardContent className="pt-5">
              <EmptyState
                icon={MessageSquare}
                title={planned ? "Chat is not available yet" : "No conversation yet"}
                description={
                  planned
                    ? `Conversations with ${agent.name} open in Phase ${agent.planned_phase}, together with its tool execution and approval workflow.`
                    : "Start a conversation with this agent."
                }
              />
              <div className="mt-2 flex gap-2 border-t pt-4">
                <Input disabled placeholder={`Message ${agent.persona}…`} aria-label="Message (unavailable)" />
                <Button disabled>Send</Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Current tasks</CardTitle>
            </CardHeader>
            <CardContent className="px-2">
              <TaskList tasks={agent.current_tasks} empty="No queued or running tasks" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Completed tasks</CardTitle>
            </CardHeader>
            <CardContent className="px-2">
              <TaskList tasks={agent.completed_tasks} empty="No completed tasks yet" />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="approvals">
          <Card>
            <CardContent className="px-2 pt-4">
              {agent.approvals.length === 0 ? (
                <EmptyState icon={ShieldCheck} title="No approval requests" description="Actions this agent proposes for human review will appear here." />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Proposed action</TH>
                      <TH>Tool</TH>
                      <TH>Risk</TH>
                      <TH>Status</TH>
                      <TH>Requested</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {agent.approvals.map((a) => (
                      <TR key={a.id}>
                        <TD>{a.summary}</TD>
                        <TD className="font-mono text-xs">{a.tool_key}</TD>
                        <TD>
                          <Badge variant={RISK[a.risk_level] ?? "secondary"}>{titleCase(a.risk_level)}</Badge>
                        </TD>
                        <TD>{titleCase(a.status)}</TD>
                        <TD className="text-xs text-muted-foreground">{formatDateTime(a.created_at)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardContent className="px-2 pt-4">
              {agent.activity.length === 0 ? (
                <EmptyState icon={ScrollText} title="No execution logs" description="Every reasoning step, tool call and error will be logged here." />
              ) : (
                <ul className="divide-y text-sm">
                  {agent.activity.map((l) => (
                    <li key={l.id} className="flex gap-3 px-3 py-2">
                      <span className="w-32 shrink-0 text-xs text-muted-foreground">{formatDateTime(l.created_at)}</span>
                      <Badge variant={l.level === "error" ? "destructive" : "secondary"}>{l.level}</Badge>
                      <span className="font-mono text-xs">{l.event}</span>
                      <span>{l.message}</span>
                      {l.is_simulated && <Badge variant="warning">Simulated</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="performance">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Total tasks", formatNumber(agent.metrics.total_tasks)],
              ["Success rate", formatPercent(agent.metrics.success_rate)],
              ["Failed tasks", formatNumber(agent.metrics.failed_tasks)],
              ["Tokens used", formatNumber(agent.metrics.input_tokens + agent.metrics.output_tokens)],
              ["AI cost", formatMoney(agent.metrics.cost_minor, "USD")],
            ].map(([label, value]) => (
              <Card key={label} className="p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 text-xl font-semibold tabular">{value}</p>
              </Card>
            ))}
          </div>
          {agent.metrics.total_tasks === 0 && (
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Bot className="size-4" /> Metrics populate once the agent starts executing tasks.
            </p>
          )}
        </TabsContent>

        <TabsContent value="configuration">
          <ConfigurationForm key={`${agent.automation_mode}:${JSON.stringify(agent.configuration)}`} agent={agent} onSaved={() => mutate()} />
        </TabsContent>

        <TabsContent value="tools">
          <ToolPermissions agent={agent} onSaved={() => mutate()} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
