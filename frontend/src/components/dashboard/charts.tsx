"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SOURCE_LABELS } from "@/lib/status";
import type { Charts } from "@/lib/types";
import { formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/utils";
import { ChartCard } from "./chart-card";

const C1 = "var(--chart-1)";
const C2 = "var(--chart-2)";
const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };
const GRID = <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="0" />;

function TooltipBox({ label, rows }: { label: string; rows: { name: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center gap-2 text-muted-foreground">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
          <span>{r.name}</span>
          <span className="ml-auto pl-3 font-medium text-foreground tabular">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

type TipProps = { active?: boolean; label?: string | number; payload?: readonly { value?: unknown; name?: unknown; color?: string }[] };

function makeTip(format: (v: number, name: string) => string, labelFmt: (l: string) => string = (l) => formatDate(l)) {
  return function Tip({ active, label, payload }: TipProps) {
    if (!active || !payload?.length) return null;
    return (
      <TooltipBox
        label={labelFmt(String(label))}
        rows={payload.map((p) => ({ name: String(p.name), value: format(Number(p.value), String(p.name)), color: p.color }))}
      />
    );
  };
}

const tick = (d: string) => formatDate(d);

export function RevenueChart({ data }: { data: Charts }) {
  const money = (v: number) => formatMoney(v, data.currency, { compact: true });
  return (
    <ChartCard
      title="Revenue"
      description="Net revenue by business date, excluding taxes"
      table={{ columns: ["Date", "Revenue", "Room revenue"], rows: data.daily.map((d) => [d.date, formatMoney(d.revenue_minor, data.currency), formatMoney(d.room_revenue_minor, data.currency)]) }}
    >
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data.daily} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C1} stopOpacity={0.18} />
                <stop offset="100%" stopColor={C1} stopOpacity={0} />
              </linearGradient>
            </defs>
            {GRID}
            <XAxis dataKey="date" tickFormatter={tick} tick={AXIS} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={money} tick={AXIS} axisLine={false} tickLine={false} width={56} />
            <Tooltip content={makeTip((v) => formatMoney(v, data.currency))} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Area type="monotone" dataKey="revenue_minor" name="Revenue" stroke={C1} strokeWidth={2} fill="url(#rev)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function OccupancyChart({ data }: { data: Charts }) {
  return (
    <ChartCard
      title="Occupancy"
      description="Rooms on the books ÷ rooms available, per night"
      table={{ columns: ["Date", "Occupancy", "Rooms sold"], rows: data.daily.map((d) => [d.date, formatPercent(d.occupancy_rate), d.rooms_sold]) }}
    >
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.daily} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            {GRID}
            <XAxis dataKey="date" tickFormatter={tick} tick={AXIS} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={(v) => `${Math.round(v * 100)}%`} domain={[0, 1]} tick={AXIS} axisLine={false} tickLine={false} width={40} />
            <Tooltip content={makeTip((v) => formatPercent(v))} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Line type="monotone" dataKey="occupancy_rate" name="Occupancy" stroke={C1} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function AdrRevparChart({ data }: { data: Charts }) {
  const money = (v: number) => formatMoney(v, data.currency, { compact: true });
  const points = data.daily.filter((d) => d.room_revenue_minor > 0);
  return (
    <ChartCard
      title="ADR and RevPAR"
      description="Average daily rate and revenue per available room (audited nights)"
      legend={[{ label: "ADR", color: C1 }, { label: "RevPAR", color: C2 }]}
      table={{ columns: ["Date", "ADR", "RevPAR"], rows: points.map((d) => [d.date, formatMoney(d.adr_minor, data.currency), formatMoney(d.revpar_minor, data.currency)]) }}
    >
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            {GRID}
            <XAxis dataKey="date" tickFormatter={tick} tick={AXIS} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={money} tick={AXIS} axisLine={false} tickLine={false} width={56} />
            <Tooltip content={makeTip((v) => formatMoney(v, data.currency))} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Line type="monotone" dataKey="adr_minor" name="ADR" stroke={C1} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
            <Line type="monotone" dataKey="revpar_minor" name="RevPAR" stroke={C2} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function HorizontalBars({ rows, format, name }: { rows: { label: string; value: number }[]; format: (v: number) => string; name: string }) {
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }} barCategoryGap={6}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={120} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={makeTip((v) => format(v), (l) => l)}
          />
          <Bar
            dataKey="value"
            name={name}
            fill={C1}
            radius={[0, 4, 4, 0]}
            maxBarSize={18}
            label={{ position: "right", fontSize: 11, fill: "var(--muted-foreground)", formatter: (v: unknown) => format(Number(v)) }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SourceChart({ data }: { data: Charts }) {
  const rows = data.reservations_by_source.map((s) => ({ label: SOURCE_LABELS[s.source] ?? s.source, value: s.count }));
  return (
    <ChartCard
      title="Reservations by source"
      description="Reservations created in the last 90 days"
      table={{ columns: ["Source", "Reservations"], rows: rows.map((r) => [r.label, r.value]) }}
    >
      <HorizontalBars rows={rows} format={(v) => formatNumber(v)} name="Reservations" />
    </ChartCard>
  );
}

export function RoomTypeChart({ data }: { data: Charts }) {
  const rows = data.revenue_by_room_type.map((r) => ({ label: r.room_type, value: r.revenue_minor }));
  const fmt = (v: number) => formatMoney(v, data.currency, { compact: true });
  return (
    <ChartCard
      title="Room revenue by room type"
      description="Room charges posted in the selected period"
      table={{ columns: ["Room type", "Room revenue"], rows: rows.map((r) => [r.label, formatMoney(r.value, data.currency)]) }}
    >
      <HorizontalBars rows={rows} format={fmt} name="Room revenue" />
    </ChartCard>
  );
}

export function HousekeepingChart({ data }: { data: Charts }) {
  return (
    <ChartCard
      title="Housekeeping performance"
      description="Tasks completed vs scheduled, last 14 days"
      legend={[{ label: "Scheduled", color: C2 }, { label: "Completed", color: C1 }]}
      table={{
        columns: ["Date", "Completed", "Scheduled", "Avg minutes"],
        rows: data.housekeeping.map((h) => [h.date, h.completed, h.total, h.avg_minutes ?? "—"]),
      }}
    >
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.housekeeping} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
            {GRID}
            <XAxis dataKey="date" tickFormatter={tick} tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={32} allowDecimals={false} />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={makeTip((v) => formatNumber(v))} />
            <Bar dataKey="total" name="Scheduled" fill={C2} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Bar dataKey="completed" name="Completed" fill={C1} radius={[4, 4, 0, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
