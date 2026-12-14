"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Tooltip } from "@/components/ui/tooltip";
import { propertyFetcher } from "@/lib/api";
import { usePropertyKey } from "@/lib/session";
import type { RoomRow } from "@/lib/types";
import { cn, titleCase } from "@/lib/utils";

type Display = "available" | "reserved" | "occupied" | "dirty" | "cleaning" | "out_of_service" | "maintenance";

const DISPLAY: Record<Display, { label: string; className: string }> = {
  available: { label: "Available", className: "border-success/40 bg-success/8" },
  occupied: { label: "Occupied", className: "border-primary/40 bg-primary/8" },
  reserved: { label: "Reserved", className: "border-indigo-400/40 bg-indigo-500/8" },
  dirty: { label: "Dirty", className: "border-warning/50 bg-warning/10" },
  cleaning: { label: "Being cleaned", className: "border-teal/50 bg-teal/10" },
  maintenance: { label: "Under maintenance", className: "border-orange-500/50 bg-orange-500/10" },
  out_of_service: { label: "Out of service", className: "border-destructive/40 bg-destructive/8" },
};

/** Single visual state for a room; the three underlying statuses stay visible in the card. */
function displayState(r: RoomRow): Display {
  if (r.maintenance_status === "out_of_order" || r.housekeeping_status === "out_of_service") return "out_of_service";
  if (r.maintenance_status === "maintenance_required") return "maintenance";
  if (r.occupancy_status === "occupied") return "occupied";
  if (r.housekeeping_status === "dirty") return "dirty";
  if (r.housekeeping_status === "cleaning_in_progress") return "cleaning";
  if (r.reserved_today) return "reserved";
  return "available";
}

export default function RoomsPage() {
  const { data, error, mutate } = useSWR<RoomRow[]>(usePropertyKey("/rooms"), propertyFetcher as never);
  const [filter, setFilter] = useState<"all" | Display>("all");
  const [type, setType] = useState("all");

  const counts = useMemo(() => {
    const c: Partial<Record<Display, number>> = {};
    data?.forEach((r) => {
      const d = displayState(r);
      c[d] = (c[d] ?? 0) + 1;
    });
    return c;
  }, [data]);
  const types = useMemo(() => Array.from(new Set(data?.map((r) => r.room_type) ?? [])), [data]);
  const floors = useMemo(() => {
    const rows = (data ?? []).filter((r) => (filter === "all" || displayState(r) === filter) && (type === "all" || r.room_type === type));
    const map = new Map<number, RoomRow[]>();
    rows.forEach((r) => map.set(r.floor, [...(map.get(r.floor) ?? []), r]));
    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [data, filter, type]);

  return (
    <div>
      <PageHeader
        title="Rooms"
        description="Live room board. Occupancy, housekeeping and maintenance are tracked as separate statuses."
        eyebrow={<Badge variant="outline">Read-only · editing and status workflows arrive in Phase 2</Badge>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => setFilter("all")} className={cn("rounded-md border px-2.5 py-1 text-xs cursor-pointer", filter === "all" && "border-primary bg-primary/10")}>
          All {data ? `(${data.length})` : ""}
        </button>
        {(Object.keys(DISPLAY) as Display[]).map((d) => (
          <button
            key={d}
            onClick={() => setFilter(d)}
            aria-pressed={filter === d}
            className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs cursor-pointer", DISPLAY[d].className, filter === d && "ring-2 ring-primary/50")}
          >
            {DISPLAY[d].label} ({counts[d] ?? 0})
          </button>
        ))}
        <div className="ml-auto w-48">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="Room type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All room types</SelectItem>
              {types.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={() => mutate()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : floors.length === 0 ? (
        <EmptyState title="No rooms match" description={data.length ? "Try another filter." : "This property has no rooms yet."} />
      ) : (
        <div className="space-y-5">
          {floors.map(([floor, rooms]) => (
            <section key={floor} aria-label={`Floor ${floor}`}>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Floor {floor}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-8 xl:grid-cols-[repeat(15,minmax(0,1fr))]">
                {rooms.map((r) => {
                  const d = displayState(r);
                  return (
                    <Tooltip
                      key={r.id}
                      content={
                        <div className="space-y-0.5">
                          <p className="font-medium">
                            Room {r.number} · {r.room_type}
                          </p>
                          <p>Occupancy: {titleCase(r.occupancy_status)}</p>
                          <p>Housekeeping: {titleCase(r.housekeeping_status)}</p>
                          <p>Maintenance: {titleCase(r.maintenance_status)}</p>
                          {r.current_guest && <p>Guest: {r.current_guest}</p>}
                          {r.reserved_today && <p>Arrival assigned today</p>}
                        </div>
                      }
                    >
                      <div tabIndex={0} className={cn("rounded-md border p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", DISPLAY[d].className)} aria-label={`Room ${r.number}, ${DISPLAY[d].label}`}>
                        <p className="text-sm font-semibold tabular">{r.number}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{r.room_type_code}</p>
                        <p className="mt-1 truncate text-[10px]">{DISPLAY[d].label}</p>
                      </div>
                    </Tooltip>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
