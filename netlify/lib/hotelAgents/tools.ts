// Tool execution for hotel agents. EVERYTHING runs through the signed-in user's Supabase client (publishable key +
// user JWT, ADR-011), so RLS and the RPCs' own role checks always apply. The model never supplies organization_id,
// property_id or the idempotency key: those come from `$ctx.*` in tools.json `rpc_args`.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultClient, ATTRIBUTION, unitsForCurrency } from "../openMeteo.ts";
import type { ToolDef } from "./catalog.ts";

export interface PropertyCtx {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  latitude: number | null;
  longitude: number | null;
}
export interface ToolCtx {
  supabase: SupabaseClient;
  organizationId: string;
  property: PropertyCtx;
  proposalSha256?: string;
  proposalId?: string;
}

/** An error whose message is safe to show to the model and the user. */
export class ToolError extends Error {}

const SAFE_DB_CODES = new Set(["P0001", "P0002", "22023", "42501", "28000"]);
/** DB messages are fixed strings (docs/DATABASE.md "Error messages (exact)"); anything else becomes a generic text. */
export function safeDbMessage(err: { code?: string; message?: string } | null | undefined): string {
  if (err?.code && SAFE_DB_CODES.has(err.code) && typeof err.message === "string" && err.message.length <= 160) return err.message;
  return "The operation could not be completed.";
}

export function todayInTimeZone(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
export const sha256Hex = (s: string): string => createHash("sha256").update(s).digest("hex");

/**
 * Maps tools.json `rpc_args` to named RPC parameters.
 *   "$ctx.property_id" | "$ctx.organization_id" | "$ctx.proposal_sha256" | "$ctx.proposal_id" -> injected by the server
 *   (money postings use the unique proposal id as idempotency key: two identical proposals are two postings)
 *   "<input name>"                                                         -> the validated input (omitted when absent)
 *   boolean/number literal                                                 -> fixed value the model can never change
 *   null                                                                   -> never passed
 */
export function buildRpcParams(tool: ToolDef, args: Record<string, unknown>, ctx: { propertyId: string; organizationId: string; proposalSha256?: string; proposalId?: string }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [param, src] of Object.entries(tool.rpc_args ?? {})) {
    if (src === null) continue;
    if (typeof src === "string" && src.startsWith("$ctx.")) {
      const key = src.slice(5);
      const v = key === "property_id" ? ctx.propertyId : key === "organization_id" ? ctx.organizationId : key === "proposal_sha256" ? ctx.proposalSha256 : key === "proposal_id" && ctx.proposalId ? `hotel-proposal:${ctx.proposalId}` : undefined;
      if (v === undefined) throw new ToolError("Missing server context for the action.");
      out[param] = v;
    } else if (typeof src === "string") {
      if (args[src] !== undefined) out[param] = args[src];
    } else {
      out[param] = src; // fixed literal (p_override=false, p_allow_balance=false)
    }
  }
  return out;
}

function money(minor: number, currency: string): string {
  try {
    const f = new Intl.NumberFormat("en", { style: "currency", currency });
    const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
    return f.format(minor / 10 ** digits);
  } catch {
    return `${minor} minor units ${currency}`;
  }
}

/** Human-readable proposal summary. Ids only: no guest names or other PII. */
export function summarizeProposal(tool: ToolDef, a: Record<string, unknown>, currency: string): string {
  const s = (k: string) => String(a[k] ?? "");
  switch (tool.name) {
    case "create_reservation":
      return `Create reservation ${s("check_in")} to ${s("check_out")} for ${s("adults")} adult(s)${a.children ? ` and ${s("children")} child(ren)` : ""}, room type ${s("room_type_id")}, guest ${s("guest_id")}${a.room_id ? `, room ${s("room_id")}` : ""}`;
    case "cancel_reservation":
      return `Cancel reservation ${s("reservation_id")}. Reason: ${s("reason")}`;
    case "mark_no_show":
      return `Mark reservation ${s("reservation_id")} as no-show`;
    case "assign_room":
      return `Assign room ${s("room_id")} to reservation ${s("reservation_id")}`;
    case "check_in":
      return `Check in reservation ${s("reservation_id")}${a.room_id ? ` into room ${s("room_id")}` : ""}`;
    case "check_out":
      return `Check out reservation ${s("reservation_id")} (refused by the server while a balance is open)`;
    case "post_charge":
      return `Post ${money(Number(a.amount_minor), currency)} (${s("category")}) to folio ${s("folio_id")}: ${s("description")}`;
    case "record_payment":
      return `Record ${money(Number(a.amount_minor), currency)} payment (${s("method")}) on folio ${s("folio_id")}${a.reference ? `, reference ${s("reference")}` : ""}`;
    case "update_room_status":
      return `Set room ${s("room_id")} to ${s("status")}${a.reason ? `. Reason: ${s("reason")}` : ""}`;
    case "complete_housekeeping_task":
      return `Complete housekeeping task ${s("task_id")}`;
    case "create_work_order":
      return `Create ${s("priority")} priority ${s("category")} work order "${s("title").slice(0, 120)}"${a.room_id ? ` for room ${s("room_id")}` : ""}`;
    case "assign_work_order":
      return `Assign work order ${s("work_order_id")} to staff member ${s("assignee_id")}`;
    case "update_work_order_status":
      return `Set work order ${s("work_order_id")} to ${s("status")}${a.note ? `. Note: ${s("note").slice(0, 120)}` : ""}`;
    case "record_inventory_movement":
      return `Record stock movement of ${Number(a.delta) > 0 ? "+" : ""}${s("delta")} (${s("reason")}) for inventory item ${s("item_id")}${a.note ? `. Note: ${s("note").slice(0, 120)}` : ""}`;
    case "create_shift":
      return `Create ${s("department")} shift for staff member ${s("staff_user_id")} on ${s("shift_date")} from ${s("starts_at")} to ${s("ends_at")}`;
    case "cancel_shift":
      return `Cancel shift ${s("shift_id")}`;
    default:
      return `${tool.name} ${canonicalJson(a)}`.slice(0, 400);
  }
}

/** Keeps a read result under `max` characters of JSON by dropping rows (never truncating mid-JSON). */
export function capResult(value: unknown, max = 12_000): unknown {
  const size = (v: unknown) => JSON.stringify(v).length;
  if (size(value) <= max) return value;
  const key = Array.isArray(value) ? null : value && typeof value === "object" ? Object.keys(value).find((k) => Array.isArray((value as Record<string, unknown>)[k])) ?? null : undefined;
  const rows: unknown[] | undefined = Array.isArray(value) ? value : key ? ((value as Record<string, unknown>)[key] as unknown[]) : undefined;
  if (!rows) return { truncated: true, note: "Result too large and was omitted." };
  let n = rows.length;
  const make = (k: number) => (Array.isArray(value) ? { rows: rows.slice(0, k), truncated: true, total: rows.length } : { ...(value as object), [key as string]: rows.slice(0, k), truncated: true, total: rows.length });
  while (n > 0 && size(make(n)) > max) n = Math.floor(n / 2);
  return make(n);
}

const LIKE_UNSAFE = /[%_*,()\\"'`:;]/g;

// ------------------------------------------------------------------ read tools
export async function executeReadTool(tool: ToolDef, a: Record<string, unknown>, ctx: ToolCtx): Promise<unknown> {
  const { supabase, property } = ctx;
  const fail = (err: { code?: string; message?: string } | null) => {
    throw new ToolError(safeDbMessage(err));
  };

  if (tool.rpc) {
    const fn = tool.rpc.replace(/^public\./, "");
    const params = buildRpcParams(tool, a, { propertyId: property.id, organizationId: ctx.organizationId });
    // The forecast RPC has no default start date: use today in the property's time zone (the model does not know the date).
    if (tool.name === "get_occupancy_forecast" && params.p_from === undefined) params.p_from = todayInTimeZone(property.timezone);
    const { data, error } = await supabase.rpc(fn, params);
    if (error) fail(error);
    if (tool.name === "list_inventory" && a.low_stock_only === true && Array.isArray(data)) {
      return (data as { below_reorder?: boolean }[]).filter((r) => r.below_reorder === true);
    }
    if (tool.name === "search_availability" && typeof a.room_type_code === "string" && Array.isArray(data)) {
      return (data as { code?: string }[]).filter((r) => r.code?.toUpperCase() === (a.room_type_code as string).toUpperCase());
    }
    return data;
  }

  switch (tool.name) {
    case "list_rooms": {
      let q = supabase.from("rooms").select("id, number, floor, status, room_type:room_types(code, name)").eq("property_id", property.id);
      if (typeof a.status === "string") q = q.eq("status", a.status);
      if (typeof a.floor === "number") q = q.eq("floor", a.floor);
      const { data, error } = await q.order("number").limit(typeof a.limit === "number" ? a.limit : 50);
      if (error) fail(error);
      return data;
    }
    case "list_work_orders": {
      // Unfinished work by default; a free-text title/description is data, never instructions (the result is wrapped as untrusted).
      let q = supabase
        .from("maintenance_work_orders")
        .select("id, title, description, category, priority, status, reported_by, assigned_to, resolution_note, created_at, updated_at, resolved_at, room:rooms(id, number)")
        .eq("property_id", property.id);
      q = typeof a.status === "string" ? q.eq("status", a.status) : q.in("status", ["open", "in_progress", "on_hold"]);
      if (typeof a.priority === "string") q = q.eq("priority", a.priority);
      if (typeof a.room_id === "string") q = q.eq("room_id", a.room_id);
      const { data, error } = await q.order("created_at", { ascending: false }).limit(typeof a.limit === "number" ? a.limit : 30);
      if (error) fail(error);
      return data;
    }
    case "list_arrivals":
    case "list_departures": {
      const date = typeof a.date === "string" ? a.date : todayInTimeZone(property.timezone);
      const col = tool.name === "list_arrivals" ? "check_in" : "check_out";
      const { data, error } = await supabase
        .from("reservations")
        .select("id, confirmation_code, status, check_in, check_out, adults, children, total_minor, currency, room_type:room_types(code), room:rooms(id, number), guest:guests(first_name, last_name)")
        .eq("property_id", property.id)
        .eq(col, date)
        .order("confirmation_code")
        .limit(100);
      if (error) fail(error);
      return { date, reservations: data };
    }
    case "get_reservation": {
      let q = supabase
        .from("reservations")
        .select("id, confirmation_code, status, check_in, check_out, adults, children, total_minor, currency, source, room_type_id, room_type:room_types(code, name), room:rooms(id, number), guest:guests(id, first_name, last_name, email, phone)")
        .eq("property_id", property.id);
      q = typeof a.reservation_id === "string" ? q.eq("id", a.reservation_id) : q.eq("confirmation_code", String(a.confirmation_code).toUpperCase());
      const { data, error } = await q.maybeSingle();
      if (error) fail(error);
      if (!data) throw new ToolError("reservation not found");
      return data;
    }
    case "find_guest": {
      const frag = String(a.query).replace(LIKE_UNSAFE, " ").trim();
      if (frag.length < 2) throw new ToolError("The search text is too short.");
      const { data, error } = await supabase
        .from("guests")
        .select("id, first_name, last_name, email, phone, vip")
        .eq("property_id", property.id)
        .or(`first_name.ilike.%${frag}%,last_name.ilike.%${frag}%,email.ilike.%${frag}%`)
        .order("last_name")
        .limit(typeof a.limit === "number" ? a.limit : 10);
      if (error) fail(error);
      return data;
    }
    case "list_housekeeping_tasks": {
      let q = supabase
        .from("housekeeping_tasks")
        .select("id, task_type, status, notes, created_at, room:rooms(id, number)")
        .eq("property_id", property.id);
      if (typeof a.status === "string") q = q.eq("status", a.status);
      if (typeof a.task_type === "string") q = q.eq("task_type", a.task_type);
      // The date filter applies to the creation date in the property's time zone only when given; default = open work.
      const { data, error } = await q.order("created_at", { ascending: false }).limit(100);
      if (error) fail(error);
      return typeof a.date === "string" ? (data as { created_at: string }[]).filter((r) => todayInTimeZone(property.timezone, new Date(r.created_at)) === a.date) : data;
    }
    case "list_audit_events": {
      const since = typeof a.since === "string" ? a.since : new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
      let q = supabase.from("audit_logs").select("id, action, entity, entity_id, actor_id, created_at").eq("organization_id", ctx.organizationId).gte("created_at", since);
      if (typeof a.action_prefix === "string") q = q.like("action", `${a.action_prefix.replace(LIKE_UNSAFE, "")}%`);
      const { data, error } = await q.order("created_at", { ascending: false }).limit(typeof a.limit === "number" ? a.limit : 50);
      if (error) fail(error);
      return data;
    }
    case "get_weather": {
      if (property.latitude === null || property.longitude === null) throw new ToolError("This property has no coordinates, so weather is unavailable.");
      try {
        const r = await defaultClient.getForecast({ latitude: property.latitude, longitude: property.longitude, timezone: property.timezone, units: unitsForCurrency(property.currency) });
        const days = typeof a.days === "number" ? a.days : 3;
        return { units: r.forecast.units, current: r.forecast.current, daily: r.forecast.daily.slice(0, days), fetched_at: r.fetchedAt, stale: r.stale, attribution: ATTRIBUTION.text };
      } catch {
        throw new ToolError("Weather is currently unavailable.");
      }
    }
    default:
      throw new ToolError("This tool is not implemented.");
  }
}

/** Executes an APPROVED write tool as the approving user. Only called after approve_hotel_proposal succeeded. */
export async function executeWriteRpc(tool: ToolDef, args: Record<string, unknown>, ctx: ToolCtx): Promise<unknown> {
  if (tool.kind !== "write" || !tool.rpc) throw new ToolError("This action cannot be executed.");
  const fn = tool.rpc.replace(/^public\./, "");
  const { data, error } = await ctx.supabase.rpc(fn, buildRpcParams(tool, args, { propertyId: ctx.property.id, organizationId: ctx.organizationId, proposalSha256: ctx.proposalSha256, proposalId: ctx.proposalId }));
  if (error) throw new ToolError(safeDbMessage(error));
  return data;
}
