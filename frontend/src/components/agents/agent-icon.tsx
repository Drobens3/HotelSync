import {
  Bot,
  Boxes,
  CalendarCheck,
  ChartColumn,
  ConciergeBell,
  HeartHandshake,
  MapPinned,
  MessagesSquare,
  MoonStar,
  Network,
  Receipt,
  ShieldCheck,
  SprayCan,
  TrendingUp,
  UsersRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  Network,
  ConciergeBell,
  CalendarCheck,
  SprayCan,
  MapPinned,
  Receipt,
  TrendingUp,
  Wrench,
  HeartHandshake,
  Boxes,
  MoonStar,
  ChartColumn,
  UsersRound,
  MessagesSquare,
  ShieldCheck,
};

export function AgentIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Bot;
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground", className)}>
      <Icon className="size-[18px]" />
    </span>
  );
}
