"use client";

import { ScrollText } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fetcher } from "@/lib/api";
import { useSession } from "@/lib/session";
import { formatDateTime } from "@/lib/utils";

interface AuditPage {
  total: number;
  limit: number;
  offset: number;
  items: { id: string; action: string; entity_type: string; entity_id: string | null; actor: string; property_id: string | null; changes: Record<string, unknown>; ip_address: string | null; created_at: string }[];
}

const LIMIT = 50;

export default function ActivityLogsPage() {
  const { propertyId, property, hasOrgPermission } = useSession();
  const [scope, setScope] = useState<"property" | "organization">("property");
  const [action, setAction] = useState("");
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
  if (scope === "property" && propertyId) params.set("property_id", propertyId);
  if (action.trim()) params.set("action", action.trim());
  const { data, error, mutate } = useSWR<AuditPage>(`/audit-logs?${params}`, fetcher as never);

  return (
    <div>
      <PageHeader title="Activity logs" description="Append-only audit trail of every state-changing action by people and AI agents." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border p-0.5">
          <Button size="sm" variant={scope === "property" ? "secondary" : "ghost"} onClick={() => (setScope("property"), setOffset(0))}>
            {property?.name ?? "Property"}
          </Button>
          {hasOrgPermission("audit:view") && (
            <Button size="sm" variant={scope === "organization" ? "secondary" : "ghost"} onClick={() => (setScope("organization"), setOffset(0))}>
              Whole organization
            </Button>
          )}
        </div>
        <Input className="max-w-xs" placeholder="Filter by action prefix, e.g. agent." value={action} onChange={(e) => (setAction(e.target.value), setOffset(0))} aria-label="Filter by action" />
      </div>
      <Card>
        <CardContent className="px-2 pt-2">
          {error ? (
            <ErrorState message={error.message} onRetry={() => mutate()} />
          ) : !data ? (
            <Skeleton className="m-3 h-64" />
          ) : data.items.length === 0 ? (
            <EmptyState icon={ScrollText} title="No activity recorded" />
          ) : (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>Time</TH>
                    <TH>Actor</TH>
                    <TH>Action</TH>
                    <TH>Entity</TH>
                    <TH>Changes</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.items.map((e) => (
                    <TR key={e.id}>
                      <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(e.created_at)}</TD>
                      <TD className="text-sm">{e.actor.startsWith("agent:") ? <Badge variant="teal">{e.actor}</Badge> : e.actor}</TD>
                      <TD>
                        <code className="text-xs">{e.action}</code>
                      </TD>
                      <TD className="text-xs text-muted-foreground">{e.entity_type}</TD>
                      <TD className="max-w-md">
                        {Object.keys(e.changes).length ? (
                          <code className="line-clamp-2 break-all text-[11px] text-muted-foreground">{JSON.stringify(e.changes)}</code>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <div className="flex items-center justify-between px-3 py-3 text-xs text-muted-foreground">
                <span>
                  {offset + 1}–{Math.min(offset + LIMIT, data.total)} of {data.total}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - LIMIT))}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={offset + LIMIT >= data.total} onClick={() => setOffset(offset + LIMIT)}>
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
