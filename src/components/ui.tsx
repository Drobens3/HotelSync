import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router-dom";
import clsx from "clsx";
import { Loader2 } from "lucide-react";

/** Small shared UI kit. All interactive controls are at least 44x44 px (HIG tap target). */

const btnBase =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";
const btnVariants = {
  primary: "bg-brand text-brand-fg hover:opacity-90",
  secondary: "border border-control bg-surface text-fg hover:bg-surface-2",
  ghost: "text-fg hover:bg-surface-2",
} as const;
type Variant = keyof typeof btnVariants;

export function Button({
  variant = "primary",
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button className={clsx(btnBase, btnVariants[variant], className)} disabled={disabled || loading} {...rest}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function LinkButton({ variant = "primary", className, ...rest }: LinkProps & { variant?: Variant }) {
  return <Link className={clsx(btnBase, btnVariants[variant], "no-underline", variant === "primary" && "!text-brand-fg", variant !== "primary" && "!text-fg", className)} {...rest} />;
}

interface FieldShell {
  label: string;
  error?: string;
  hint?: string;
}

const inputCls =
  "min-h-11 w-full rounded-xl border border-control bg-surface px-3 text-base text-fg placeholder:text-muted aria-[invalid=true]:border-danger";

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldShell>(function TextField(
  { label, error, hint, className, ...rest },
  ref,
) {
  const id = useId();
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input ref={ref} id={id} className={clsx(inputCls, className)} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...rest} />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
});

export function SelectField({
  label,
  error,
  children,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & FieldShell & { children: ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select id={id} className={clsx(inputCls, className)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} {...rest}>
        {children}
      </select>
      {error && (
        <p id={`${id}-err`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const tones = {
  error: "border-danger bg-danger-bg text-danger-fg",
  success: "border-line bg-success-bg text-success-fg",
  info: "border-line bg-surface-2 text-fg",
  warn: "border-line bg-warn-bg text-warn-fg",
} as const;

/** Errors use role="alert"; everything else role="status". */
export function Alert({ tone = "error", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={clsx("rounded-xl border px-4 py-3 text-sm", tones[tone], className)}>
      {children}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx("rounded-2xl border border-line bg-surface p-5", className)}>{children}</section>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-8 text-muted">
      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-lg font-bold", className)}>
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-accent-fill text-base font-extrabold text-slate-950">
        H
      </span>
      HotelSync
    </span>
  );
}
