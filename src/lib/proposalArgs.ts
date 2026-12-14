import type { MemberRole } from "./types";
import { memberLabel, type MemberOption } from "./opsExpansion";

/**
 * Human-readable rendering model for hotel-agent proposal arguments (Vera finding L5).
 * Pure: resolves ids using lookups the approver can already read under RLS. Everything returned is
 * plain strings; the UI renders them as React text nodes only (no HTML, no markdown, no links).
 */

export interface ArgLookups {
  rooms: Map<string, string>; // room id -> room number
  workOrders: Map<string, string>; // work order id -> title (user-entered)
  items: Map<string, { sku: string; name: string }>;
  members: MemberOption[];
  me: string | null;
  roleName: (r: string) => string;
}

export type ArgKind = "plain" | "resolved" | "unresolved" | "free_text" | "hidden";
export interface ArgRow {
  key: string;
  label: string;
  value: string;
  kind: ArgKind;
}

export type LookupNeeds = { rooms: boolean; workOrders: boolean; items: boolean; members: boolean };

const ROOM_KEYS = new Set(["room_id"]);
const WO_KEYS = new Set(["work_order_id"]);
const ITEM_KEYS = new Set(["item_id"]);
const STAFF_KEYS = new Set(["staff_user_id", "assignee_id", "user_id"]);
/** Other ids we cannot resolve with the reads an approver has; shown raw and labelled. */
const OTHER_ID_KEYS = new Set(["reservation_id", "guest_id", "room_type_id", "folio_id", "task_id", "shift_id", "conversation_id"]);
/** Staff- or guest-entered free text: never verified. */
const FREE_TEXT_KEYS = new Set(["title", "description", "note", "reason", "reference", "query", "guest_message"]);
const COST_KEY = /unit_?cost|cost/i;

const LABELS: Record<string, string> = {
  room_id: "Room", work_order_id: "Work order", item_id: "Inventory item", staff_user_id: "Staff member", assignee_id: "Assignee", user_id: "Staff member",
  title: "Title", description: "Description", note: "Note", reason: "Reason", reference: "Reference", query: "Search text",
};
const labelFor = (k: string): string => LABELS[k] ?? k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Which lookups are worth fetching for these args (keeps reads minimal). */
export function lookupNeeds(args: Record<string, unknown>): LookupNeeds {
  const keys = Object.keys(args);
  return {
    rooms: keys.some((k) => ROOM_KEYS.has(k)),
    workOrders: keys.some((k) => WO_KEYS.has(k)),
    items: keys.some((k) => ITEM_KEYS.has(k)),
    members: keys.some((k) => STAFF_KEYS.has(k)),
  };
}

/** Cost values are for owner/manager only; housekeeping and others never see them. */
export const mayViewCost = (role: MemberRole | string | null | undefined): boolean => role === "owner" || role === "manager";

function scalar(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return "[unreadable value]";
  }
}

export function describeArgs(args: Record<string, unknown>, lk: ArgLookups, role: MemberRole | string | null | undefined): ArgRow[] {
  const rows: ArgRow[] = [];
  for (const [key, raw] of Object.entries(args ?? {})) {
    const label = labelFor(key);
    if (COST_KEY.test(key) && !mayViewCost(role)) {
      rows.push({ key, label, value: "Hidden for your role", kind: "hidden" });
      continue;
    }
    const value = scalar(raw);
    const unresolved = (): ArgRow => ({ key, label, value: `${value} (unresolved id)`, kind: "unresolved" });
    if (ROOM_KEYS.has(key)) {
      const n = lk.rooms.get(value);
      rows.push(n ? { key, label, value: `Room ${n}`, kind: "resolved" } : unresolved());
    } else if (WO_KEYS.has(key)) {
      const t = lk.workOrders.get(value);
      rows.push(t !== undefined ? { key, label, value: t, kind: "free_text" } : unresolved());
    } else if (ITEM_KEYS.has(key)) {
      const it = lk.items.get(value);
      rows.push(it ? { key, label, value: `${it.sku} · ${it.name}`, kind: "resolved" } : unresolved());
    } else if (STAFF_KEYS.has(key)) {
      const known = value && (value === lk.me || lk.members.some((m) => m.user_id === value));
      rows.push(known ? { key, label, value: memberLabel(value, lk.members, lk.me, lk.roleName), kind: "resolved" } : unresolved());
    } else if (OTHER_ID_KEYS.has(key)) {
      rows.push(unresolved());
    } else if (FREE_TEXT_KEYS.has(key)) {
      rows.push({ key, label, value, kind: "free_text" });
    } else {
      rows.push({ key, label, value, kind: "plain" });
    }
  }
  return rows;
}

/** Raw JSON for audit view, with cost fields removed for roles that may not see costs. */
export function redactedArgsJson(args: Record<string, unknown>, role: MemberRole | string | null | undefined): string {
  const safe = Object.fromEntries(Object.entries(args ?? {}).map(([k, v]) => [k, COST_KEY.test(k) && !mayViewCost(role) ? "[hidden]" : v]));
  return JSON.stringify(safe, null, 2);
}
