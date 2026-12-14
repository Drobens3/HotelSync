"use client";

import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BedDouble,
  Bot,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  DoorOpen,
  Gauge,
  Info,
  KeyRound,
  ShieldAlert,
  SprayCan,
  Wallet,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { AdrRevparChart, HousekeepingChart, OccupancyChart, RevenueChart, RoomTypeChart, SourceChart } from "@/components/dashboard/charts";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { propertyFetcher } from "@/lib/api";
import { usePropertyKey, useSession } from "@/lib/session";
import { RESERVATION_STATUS, SOURCE_LABELS } from "@/lib/status";
import type { Charts, Kpis, Lists, ReservationRow } from "@/lib/types";
import { formatDate, formatMoney, formatPercent, timeAgo, titleCase } from "@/lib/utils";

function KpiGrid({ k }: { k: Kpis }) {
  const m = (v: number) => formatMoney(v, k.currency);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7" data-testid="kpi-grid">
      <KpiCard label="Revenue today" value={m(k.revenue_today_minor)} hint={`Business date ${formatDate(k.business_date)}`} icon={CircleDollarSign} />
      <KpiCard label="Revenue this month" value={formatMoney(k.revenue_month_minor, k.currency, { compact: true })} hint="Net of taxes" icon={Wallet} />
      <KpiCard label="Occupancy tonight" value={formatPercent(k.occupancy_rate)} hint={`${k.rooms_sold_tonight} of ${k.rooms_total} rooms`} icon={Gauge} />
      <KpiCard label="Available rooms" value={k.available_rooms} hint="Unsold for tonight" icon={KeyRound} href="/app/rooms" />
      <KpiCard label="Occupied rooms" value={k.occupied_rooms} hint="Guests in house" icon={BedDouble} href="/app/rooms" />
      <KpiCard label="Arrivals today" value={k.arrivals_today} icon={ArrowDownLeft} />
      <KpiCard label="Departures today" value={k.departures_today} icon={ArrowUpRight} />
      <KpiCard label="Pending reservations" value={k.pending_reservations} hint="Awaiting confirmation" icon={CalendarClock} />
      <KpiCard label="Rooms awaiting cleaning" value={k.rooms_awaiting_cleaning} icon={SprayCan} tone={k.rooms_awaiting_cleaning > 30 ? "warning" : "default"} href="/app/rooms" />
      <KpiCard label="Outstanding balances" value={formatMoney(k.outstanding_balance_minor, k.currency, { compact: true })} hint="Open guest folios" icon={Wallet} />
      <KpiCard label="Maintenance tickets" value={k.active_maintenance_tickets} hint="Open or in progress" icon={Wrench} />
      <KpiCard label="Active AI agents" value={`${k.active_ai_agents} / 15`} hint="Agents launch in Phase 3" icon={Bot} href="/app/agents" />
      <KpiCard label="Pending AI approvals" value={k.pending_ai_approvals} icon={ShieldAlert} href="/app/command-center" />
      <KpiCard label="AI tasks completed" value={k.ai_tasks_completed_today} hint="Today" icon={CheckCircle2} />
    </div>
  );
}

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      {Array.from({ length: 14 }).map((_, i) => (
        <Skeleton key={i} className="h-[104px]" />
      ))}
    </div>
  );
}

function ReservationTable({ rows, empty, dateField }: { rows: ReservationRow[]; empty: string; dateField?: "check_in_date" | "check_out_date" }) {
  if (!rows.length) return <EmptyState title={empty} className="py-8" />;
  return (
    <Table>
      <THead>
        <TR>
          <TH>Guest</TH>
          <TH>Room</TH>
          <TH>{dateField === "check_out_date" ? "Departs" : "Stay"}</TH>
          <TH>Status</TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.id}>
            <TD>
              <p className="font-medium">{r.guest_name}</p>
              <p className="text-xs text-muted-foreground">
                {r.confirmation_number} · {SOURCE_LABELS[r.source] ?? r.source}
              </p>
            </TD>
            <TD className="tabular">{r.rooms ?? <span className="text-muted-foreground">Unassigned</span>}</TD>
            <TD className="whitespace-nowrap text-xs text-muted-foreground">
              {formatDate(r.check_in_date)} – {formatDate(r.check_out_date)} · {r.nights}n
            </TD>
            <TD>
              <Badge variant={RESERVATION_STATUS[r.status] ?? "secondary"}>{titleCase(r.status)}</Badge>
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

const ALERT_ICON = { critical: ShieldAlert, warning: AlertTriangle, info: Info } as const;
const ALERT_COLOR = { critical: "text-destructive", warning: "text-warning", info: "text-primary" } as const;

function AlertsCard({ lists }: { lists: Lists }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Operational alerts</CardTitle>
          <CardDescription>Derived from live maintenance, housekeeping and front desk data</CardDescription>
        </div>
        <Badge variant="secondary">{lists.alerts.length}</Badge>
      </CardHeader>
      <CardContent className="px-0">
        {lists.alerts.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No alerts" description="Everything looks on track." className="py-6" />
        ) : (
          <ul className="divide-y">
            {lists.alerts.map((a, i) => {
              const Icon = ALERT_ICON[a.severity];
              return (
                <li key={i} className="flex items-start gap-3 px-5 py-2.5">
                  <Icon className={`mt-0.5 size-4 shrink-0 ${ALERT_COLOR[a.severity]}`} aria-label={a.severity} />
                  <div className="min-w-0">
                    <p className="text-sm">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {titleCase(a.severity)} · {a.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TasksCard({ lists }: { lists: Lists }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Tasks requiring attention</CardTitle>
          <CardDescription>High-priority housekeeping and unassigned maintenance</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {lists.tasks.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="Nothing needs attention" className="py-6" />
        ) : (
          <ul className="divide-y">
            {lists.tasks.map((t, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-2.5">
                {t.type === "maintenance" ? <Wrench className="size-4 text-muted-foreground" /> : <SprayCan className="size-4 text-muted-foreground" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{t.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {titleCase(t.status)}
                    {t.due_at ? ` · due ${new Date(t.due_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}
                  </p>
                </div>
                <Badge variant={t.priority === "urgent" ? "destructive" : t.priority === "high" ? "warning" : "secondary"}>{titleCase(t.priority)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AiCard({ lists }: { lists: Lists }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>AI activity and approvals</CardTitle>
          <CardDescription>Agent actions and decisions waiting for a human</CardDescription>
        </div>
        <Link href="/app/agents" className="text-xs text-primary hover:underline">
          Control Center
        </Link>
      </CardHeader>
      <CardContent>
        {lists.recent_ai_activity.length === 0 && lists.pending_approvals.length === 0 ? (
          <EmptyState
            icon={Bot}
            title="No agent activity yet"
            description="All 15 agents are configured but not active. The first agents (Management, Front Desk, Reservation, Housekeeping, Billing, Communication) launch in Phase 3."
            className="py-6"
          />
        ) : (
          <ul className="space-y-2 text-sm">
            {lists.pending_approvals.map((a) => (
              <li key={a.id} className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-warning" /> {a.summary}
              </li>
            ))}
            {lists.recent_ai_activity.map((a, i) => (
              <li key={i} className="flex items-center gap-2 text-muted-foreground">
                <Bot className="size-4" /> {a.message} · {timeAgo(a.created_at)}
                {a.is_simulated && <Badge variant="warning">Simulated</Badge>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { property, me } = useSession();
  const kpis = useSWR<Kpis>(usePropertyKey("/dashboard/kpis"), propertyFetcher as never, { refreshInterval: 60_000 });
  const charts = useSWR<Charts>(usePropertyKey("/dashboard/charts?days=30"), propertyFetcher as never);
  const lists = useSWR<Lists>(usePropertyKey("/dashboard/lists"), propertyFetcher as never, { refreshInterval: 60_000 });

  if (!property) {
    return <EmptyState icon={DoorOpen} title="No property access" description="Ask an administrator to grant you access to a property." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={me.organization.is_demo ? <Badge variant="warning">Demo data — fictional</Badge> : undefined}
        title={property.name}
        description={
          kpis.data
            ? `Business date ${formatDate(kpis.data.business_date, { weekday: "long", year: "numeric" })} · ${property.timezone}`
            : "Loading operations overview…"
        }
      />

      {kpis.error ? <ErrorState message={kpis.error.message} onRetry={() => kpis.mutate()} /> : kpis.data ? <KpiGrid k={kpis.data} /> : <KpiSkeleton />}

      {charts.error ? (
        <ErrorState message={charts.error.message} onRetry={() => charts.mutate()} />
      ) : charts.data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <RevenueChart data={charts.data} />
          <OccupancyChart data={charts.data} />
          <AdrRevparChart data={charts.data} />
          <RoomTypeChart data={charts.data} />
          <SourceChart data={charts.data} />
          <HousekeepingChart data={charts.data} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </div>
      )}

      {lists.data ? (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            <AlertsCard lists={lists.data} />
            <TasksCard lists={lists.data} />
            <AiCard lists={lists.data} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Upcoming arrivals</CardTitle>
                  <CardDescription>Expected today, not yet checked in</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-2">
                <ReservationTable rows={lists.data.arrivals} empty="No more arrivals today" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Upcoming departures</CardTitle>
                  <CardDescription>Due out today, still in house</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-2">
                <ReservationTable rows={lists.data.departures} empty="No more departures today" dateField="check_out_date" />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recent reservations</CardTitle>
                <CardDescription>Most recently created</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-2">
              <ReservationTable rows={lists.data.recent_reservations} empty="No reservations yet" />
            </CardContent>
          </Card>
        </>
      ) : lists.error ? (
        <ErrorState message={lists.error.message} onRetry={() => lists.mutate()} />
      ) : (
        <Skeleton className="h-64" />
      )}
    </div>
  );
}
