import { cn, initials } from "@/lib/utils";

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white dark:bg-slate-700",
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
