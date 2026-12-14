"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api, fetcher } from "@/lib/api";
import { cn, timeAgo } from "@/lib/utils";

interface NotificationList {
  unread: number;
  items: { id: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string }[];
}

export function NotificationsMenu() {
  const { data, mutate } = useSWR<NotificationList>("/notifications", fetcher as (k: string) => Promise<NotificationList>, {
    refreshInterval: 60_000,
  });
  const markAll = async () => {
    await api("/notifications/read-all", { method: "POST" });
    mutate();
  };
  const markOne = async (id: string) => {
    await api(`/notifications/${id}/read`, { method: "POST" });
    mutate();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`} className="relative">
          <Bell />
          {data?.unread ? (
            <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-white">
              {data.unread > 9 ? "9+" : data.unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          {data?.unread ? (
            <button className="text-xs text-primary hover:underline cursor-pointer" onClick={markAll}>
              Mark all as read
            </button>
          ) : null}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {!data?.items.length ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">You&apos;re all caught up.</p>
          ) : (
            data.items.map((n) => (
              <Link
                key={n.id}
                href={n.link ?? "/app/notifications"}
                onClick={() => !n.read && markOne(n.id)}
                className={cn("block border-b px-3 py-2.5 last:border-0 hover:bg-muted/60", !n.read && "bg-primary/5")}
              >
                <div className="flex items-start gap-2">
                  {!n.read && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />}
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(n.created_at)}</p>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
        <Link href="/app/notifications" className="block border-t px-3 py-2 text-center text-xs text-primary hover:bg-muted/60">
          View all
        </Link>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
