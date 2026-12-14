"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { SessionProvider } from "@/lib/session";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen" aria-busy="true" aria-label="Loading HotelSync">
      <div className="hidden w-60 border-r bg-sidebar lg:block" />
      <div className="flex-1">
        <div className="h-14 border-b" />
        <div className="space-y-4 p-6">
          <Skeleton className="h-7 w-48" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  // The shell only renders after the session loads in the browser, so reading
  // localStorage during the first client render is safe.
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem("hs_sidebar") === "collapsed",
  );
  const toggle = () => {
    setCollapsed((c) => {
      window.localStorage.setItem("hs_sidebar", c ? "expanded" : "collapsed");
      return !c;
    });
  };
  return (
    <SessionProvider fallback={<ShellSkeleton />}>
      <div className="flex min-h-screen">
        <Sidebar collapsed={collapsed} onToggle={toggle} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">{children}</main>
        </div>
      </div>
    </SessionProvider>
  );
}
