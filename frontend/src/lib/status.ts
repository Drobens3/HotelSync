import type { BadgeVariant } from "@/components/ui/badge";

export const AGENT_STATUS: Record<string, { label: string; variant: BadgeVariant; dot: string }> = {
  active: { label: "Active", variant: "success", dot: "bg-success" },
  idle: { label: "Idle", variant: "secondary", dot: "bg-slate-400" },
  working: { label: "Working", variant: "default", dot: "bg-primary" },
  awaiting_approval: { label: "Awaiting approval", variant: "warning", dot: "bg-warning" },
  paused: { label: "Paused", variant: "warning", dot: "bg-warning" },
  error: { label: "Error", variant: "destructive", dot: "bg-destructive" },
  disabled: { label: "Disabled", variant: "secondary", dot: "bg-slate-300 dark:bg-slate-600" },
};

export const RESERVATION_STATUS: Record<string, BadgeVariant> = {
  pending: "warning",
  confirmed: "default",
  checked_in: "success",
  checked_out: "secondary",
  cancelled: "destructive",
  no_show: "destructive",
};

export const RISK: Record<string, BadgeVariant> = { low: "success", medium: "warning", high: "destructive" };

export const SOURCE_LABELS: Record<string, string> = {
  direct: "Direct",
  website: "Website",
  phone: "Phone",
  walk_in: "Walk-in",
  booking_com: "Booking.com",
  expedia: "Expedia",
  airbnb: "Airbnb",
  corporate: "Corporate",
  travel_agent: "Travel agent",
};
