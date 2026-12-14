import { useId, type ReactNode, type TextareaHTMLAttributes } from "react";
import clsx from "clsx";
import { AlertTriangle } from "lucide-react";
import { NO_GUEST_DETAILS } from "../lib/opsExpansion";

/** Shared pieces of the Phase 10 operations screens. */

export function TextAreaField({ label, hint, error, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <textarea
        id={id}
        rows={3}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={clsx("min-h-11 w-full rounded-xl border border-control bg-surface px-3 py-2 text-base text-fg aria-[invalid=true]:border-danger", className)}
        {...rest}
      />
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-err`} className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

/** Hint for every free-text field: the new tables hold no guest data. */
export const freeTextHint = (max: number): string => `${NO_GUEST_DETAILS} Up to ${max.toLocaleString("en-US")} characters.`;

const TONES = {
  neutral: "border-line bg-surface-2 text-fg",
  info: "border-line bg-brand-soft text-brand-soft-fg",
  warn: "border-line bg-warn-bg text-warn-fg",
  danger: "border-danger bg-danger-bg text-danger-fg",
  success: "border-line bg-success-bg text-success-fg",
} as const;

/** Text pill; meaning is always in the words, never in the colour alone. */
export function Pill({ tone = "neutral", children, icon }: { tone?: keyof typeof TONES; children: ReactNode; icon?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONES[tone])}>
      {icon && <AlertTriangle className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function DataTable({ caption, children, minWidth = "36rem", testId, maxHeightClass }: { caption: string; children: ReactNode; minWidth?: string; testId?: string; maxHeightClass?: string }) {
  return (
    <div className={clsx("overflow-auto rounded-2xl border border-line bg-surface", maxHeightClass)} tabIndex={0} role="region" aria-label={`${caption} (scrollable)`}>
      <table className="w-full text-left text-sm" style={{ minWidth }} data-testid={testId}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
export const Th = ({ children, right }: { children: ReactNode; right?: boolean }) => (
  <th scope="col" className={clsx("px-3 py-3 font-semibold", right && "text-right")}>{children}</th>
);

/** Plain-language note shown instead of a control the role may not use. */
export function RoleNote({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
