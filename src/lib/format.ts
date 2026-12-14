import type { RoomStatus } from "./types";

/**
 * Display-only formatting of integer minor units. Authoritative money values are computed in
 * the database; the browser only renders them.
 */
export function formatMoney(minor: number, currency: string, locale = "en-US"): string {
  if (!Number.isFinite(minor)) return "—";
  let digits = 2;
  try {
    digits = new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return `${minor} ${currency}`;
  }
  const major = minor / 10 ** digits;
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(major);
}

/** `percent` is already 0-100 (get_dashboard contract). */
export function formatPercent(percent: number, locale = "en-US"): string {
  if (!Number.isFinite(percent)) return "—";
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 0 }).format(percent)}%`;
}

export function formatInt(n: number, locale = "en-US"): string {
  return new Intl.NumberFormat(locale).format(n);
}

const STATUS_LABELS: Record<RoomStatus, string> = {
  available: "Available",
  occupied: "Occupied",
  dirty: "Dirty",
  clean: "Clean",
  inspected: "Inspected",
  out_of_order: "Out of order",
  out_of_service: "Out of service",
};

export function roomStatusLabel(s: string): string {
  return STATUS_LABELS[s as RoomStatus] ?? s.replace(/_/g, " ");
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  manager: "Manager",
  front_desk: "Front desk",
  housekeeping: "Housekeeping",
  accountant: "Accountant",
  viewer: "Viewer",
  user: "User",
  super_admin: "Super administrator",
};

export function roleLabel(r: string): string {
  return ROLE_LABELS[r] ?? r;
}
