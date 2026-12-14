import type { ReactNode } from "react";
import clsx from "clsx";
import { Alert, Button, Card, Loading } from "./ui";
import { roomStatusLabel } from "../lib/format";

/** Loading / error / empty building blocks shared by the operations screens. */
export function ErrorRetry({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="space-y-3">
      <Alert>{message}</Alert>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <Card className="text-muted">{children}</Card>;
}

/** loading -> spinner, error -> alert + retry, otherwise render children */
export function AsyncView({ loading, error, onRetry, label, children }: { loading: boolean; error: string | null; onRetry?: () => void; label?: string; children: ReactNode }) {
  if (error) return <ErrorRetry message={error} onRetry={onRetry} />;
  if (loading) return <Loading label={label} />;
  return <>{children}</>;
}

const TONE: Record<string, string> = {
  confirmed: "border-line bg-brand-soft text-brand-soft-fg",
  pending: "border-line bg-warn-bg text-warn-fg",
  checked_in: "border-line bg-success-bg text-success-fg",
  checked_out: "border-line bg-surface-2 text-fg",
  cancelled: "border-danger bg-danger-bg text-danger-fg",
  no_show: "border-danger bg-danger-bg text-danger-fg",
  open: "border-line bg-warn-bg text-warn-fg",
  in_progress: "border-line bg-brand-soft text-brand-soft-fg",
  done: "border-line bg-success-bg text-success-fg",
  closed: "border-line bg-surface-2 text-fg",
  available: "border-line bg-success-bg text-success-fg",
  clean: "border-line bg-success-bg text-success-fg",
  inspected: "border-line bg-brand-soft text-brand-soft-fg",
  occupied: "border-line bg-surface-2 text-fg",
  dirty: "border-line bg-warn-bg text-warn-fg",
  out_of_order: "border-danger bg-danger-bg text-danger-fg",
  out_of_service: "border-danger bg-danger-bg text-danger-fg",
};

export const RES_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  checked_out: "Checked out",
  cancelled: "Cancelled",
  no_show: "No-show",
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  closed: "Closed",
};

/** Status is always conveyed by text, never by colour alone. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const label = RES_STATUS_LABEL[status] ?? roomStatusLabel(status);
  return (
    <span data-status={status} className={clsx("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONE[status] ?? "border-line bg-surface-2 text-fg", className)}>
      {label}
    </span>
  );
}

export function guestName(g: { first_name: string; last_name: string } | null | undefined): string {
  return g ? `${g.first_name} ${g.last_name}` : "Guest";
}
