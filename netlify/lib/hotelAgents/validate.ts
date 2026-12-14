// Server-side re-validation of model-produced tool input: the strict JSON schema from tools.json plus the
// `server_validation` bounds (which strict mode cannot express on the wire) and the named _rules.
// The model's output is never trusted: this runs before any read, any proposal and again before execution.
import type { ToolDef } from "./catalog.ts";

export type Validation = { ok: true; value: Record<string, unknown> } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
/** 12+ digits, optionally separated by single spaces or dashes: could be a card number. */
const DIGIT_RUN = /(?:\d[ -]?){12,}/;

// Card numbers and card security codes (Vera L3). Mirror of SQL private.looks_like_card_number
// (supabase/migrations/20261220000003_phase10_review_fixes.sql); the database is the authority, this catches it early.
const UUID_ANY = /(?<![0-9a-f])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-f])/gi;
const ISO_DATETIME = /(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]+)?)?(?:Z|[+-][0-9]{2}(?::?[0-9]{2})?)?(?![0-9])/gi;
/** 13 to 19 digits separated by at most 3 characters that are neither digits nor letters. */
const CARD_RUN = /(?:[0-9][^0-9A-Za-z]{0,3}){12,18}[0-9]/g;
const CARD_CODE = /\b(?:cvv2?|cvc2?|csc|cvn|cid|security code|verification (?:code|value|number))\b[^0-9]{0,15}[0-9]{3,4}(?![0-9])/i;

export function luhnValid(s: string): boolean {
  const digits = s.replace(/[^0-9]/g, "");
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[digits.length - 1 - i]);
    const m = i % 2 === 1 ? d * 2 : d;
    sum += Math.floor(m / 10) + (m % 10);
  }
  return digits.length > 0 && sum % 10 === 0;
}
/** UUIDs and ISO date-times are ignored; 16+ digits are always refused, 13 to 15 digits only when Luhn passes (phone numbers have 7 to 15 digits). */
export function looksLikeCardNumber(text: string): boolean {
  const cleaned = text.replace(UUID_ANY, " ").replace(ISO_DATETIME, " ");
  for (const m of cleaned.matchAll(CARD_RUN)) {
    if (m[0].replace(/[^0-9]/g, "").length >= 16 || luhnValid(m[0])) return true;
  }
  return CARD_CODE.test(text);
}

export function isRealDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const nightsBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const fail = (message: string): Validation => ({ ok: false, message });

export function validateToolInput(tool: ToolDef, input: unknown): Validation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("Tool input must be an object");
  const obj = input as Record<string, unknown>;
  const props = tool.input_schema.properties;
  for (const k of Object.keys(obj)) if (!Object.hasOwn(props, k)) return fail(`Unknown field "${k}"`);
  for (const r of tool.input_schema.required) if (obj[r] === undefined) return fail(`Missing required field "${r}"`);

  const sv = tool.server_validation as Record<string, Record<string, number> | string[]>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const p = props[k];
    let val: unknown = v;
    if (p.type === "string") {
      if (typeof v !== "string") return fail(`"${k}" must be a string`);
      if (p.enum && !p.enum.includes(v)) return fail(`"${k}" must be one of: ${p.enum.join(", ")}`);
      if (p.format === "uuid" && !UUID.test(v)) return fail(`"${k}" must be a UUID`);
      // Vera F1: ids are canonical lower-case from here on (the proposal hash, the stored arguments and the SQL idempotency-key
      // match all use the lower-case spelling; the database refuses an upper-case UUID in proposal arguments).
      if (p.format === "uuid") val = v.toLowerCase();
      if (p.format === "date" && !isRealDate(v)) return fail(`"${k}" must be a real date (YYYY-MM-DD)`);
      if (v.includes("\u0000")) return fail(`"${k}" contains invalid characters`);
    } else if (p.type === "integer") {
      if (typeof v !== "number" || !Number.isSafeInteger(v)) return fail(`"${k}" must be an integer`);
    } else if (p.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) return fail(`"${k}" must be a number`);
    } else if (p.type === "boolean") {
      if (typeof v !== "boolean") return fail(`"${k}" must be a boolean`);
    }
    const b = sv[k] as Record<string, number> | undefined;
    if (b && !Array.isArray(b)) {
      if (typeof v === "number") {
        if (b.minimum !== undefined && v < b.minimum) return fail(`"${k}" must be at least ${b.minimum}`);
        if (b.maximum !== undefined && v > b.maximum) return fail(`"${k}" must be at most ${b.maximum}`);
        if (b.not_equal !== undefined && v === b.not_equal) return fail(`"${k}" must not be ${b.not_equal}`);
      }
      if (typeof v === "string") {
        if (b.minLength !== undefined && v.length < b.minLength) return fail(`"${k}" must have at least ${b.minLength} characters`);
        if (b.maxLength !== undefined && v.length > b.maxLength) return fail(`"${k}" must have at most ${b.maxLength} characters`);
      }
    }
    out[k] = val;
  }

  // ---- named rules (tools.json `_rules`)
  const ci = out.check_in as string | undefined;
  const co = out.check_out as string | undefined;
  if (ci !== undefined && co !== undefined) {
    const n = nightsBetween(ci, co);
    if (n < 1) return fail("check_out must be after check_in");
    if (n > 30) return fail("Stays are limited to 30 nights");
  }
  if (tool.name === "get_reservation") {
    if ((out.confirmation_code === undefined) === (out.reservation_id === undefined)) return fail("Provide exactly one of confirmation_code or reservation_id");
  }
  if (tool.name === "update_room_status") {
    if (out.status === "out_of_order" || out.status === "out_of_service") {
      const r = out.reason;
      if (typeof r !== "string" || r.length < 3 || r.length > 200) return fail("A reason of 3-200 characters is required for this status");
    }
  }
  // Phase 10 operations tools (the database re-checks everything; these bound the size of results and catch typos early).
  if (tool.name === "list_shifts" || tool.name === "get_analytics_report") {
    const from = out.from as string | undefined;
    const to = out.to as string | undefined;
    if (from !== undefined && to !== undefined) {
      const days = nightsBetween(from, to) + 1;
      const max = tool.name === "list_shifts" ? 31 : 92;
      if (days < 1) return fail('"to" must not be before "from"');
      if (days > max) return fail(`The date range is limited to ${max} days`);
    }
  }
  if (tool.name === "create_shift") {
    for (const k of ["starts_at", "ends_at"]) {
      if (typeof out[k] === "string" && !TIME.test(out[k] as string)) return fail(`"${k}" must be a 24-hour time (HH:MM)`);
    }
  }
  if (tool.name === "record_payment" && typeof out.reference === "string" && DIGIT_RUN.test(out.reference)) {
    return fail("The reference must not contain a card number (12 or more digits)");
  }
  if (tool.kind === "write") {
    for (const [k, v] of Object.entries(out)) {
      if (typeof v === "string" && looksLikeCardNumber(v)) return fail(`"${k}" must not contain card numbers`);
    }
  }
  return { ok: true, value: out };
}
