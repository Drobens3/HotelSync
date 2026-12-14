"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { api, fetcher } from "@/lib/api";
import { cn, formatDateTime } from "@/lib/utils";

interface NotificationList {
  unread: number;
  items: { id: string; category: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string }[];
}

export default function NotificationsPage() {
  const { data, error, mutate } = useSWR<NotificationList>("/notifications", fetcher as never);
  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Alerts and messages addressed to you."
        actions={
          data?.unread ? (
            <Button variant="outline" size="sm" onClick={async () => (await api("/notifications/read-all", { method: "POST" }), mutate())}>
              Mark all as read
            </Button>
          ) : null
        }
      />
      <Card>
        <CardContent className="px-0 pt-0">
          {error ? (
            <ErrorState message={error.message} onRetry={() => mutate()} />
          ) : !data ? (
            <Skeleton className="m-4 h-40" />
          ) : data.items.length === 0 ? (
            <EmptyState icon={Bell} title="No notifications" />
          ) : (
            <ul className="divide-y">
              {data.items.map((n) => (
                <li key={n.id} className={cn("flex items-start gap-3 px-5 py-3", !n.read && "bg-primary/5")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(n.created_at)} · {n.category}
                      {n.link && (
                        <>
                          {" · "}
                          <Link href={n.link} className="text-primary hover:underline">
                            Open
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  {!n.read && (
                    <Button variant="ghost" size="sm" onClick={async () => (await api(`/notifications/${n.id}/read`, { method: "POST" }), mutate())}>
                      Mark read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
