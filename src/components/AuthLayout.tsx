import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Brand } from "./ui";

/** Centered card used by all pre-login pages. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 p-4 sm:p-6">
      <Link to="/" className="self-center no-underline !text-fg" aria-label="HotelSync home">
        <Brand />
      </Link>
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
        <div className="mt-5 space-y-4">{children}</div>
      </div>
      {footer && <p className="text-center text-sm text-muted">{footer}</p>}
    </main>
  );
}
