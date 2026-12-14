import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-navy dark:fill-white" />
      <path d="M10 9v14M22 9v14M10 16h12" className="stroke-white dark:stroke-navy" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="22" cy="9" r="2.6" fill="#14B8A6" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight">HotelSync</span>
    </span>
  );
}
