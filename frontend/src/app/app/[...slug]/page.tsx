"use client";

import { CalendarRange } from "lucide-react";
import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { findNavItem } from "@/lib/navigation";

const PHASE_NAMES: Record<number, string> = {
  2: "Core Hotel Management",
  3: "Core AI Agents",
  4: "Financial Management",
  5: "Advanced AI Agents",
  6: "Advanced Operations",
  7: "Commercial SaaS",
};

/** Modules on the roadmap render this honest placeholder instead of a fake UI. */
export default function PlannedModulePage() {
  const pathname = usePathname();
  const item = findNavItem(pathname);
  if (!item || item.availability === "live") notFound();
  const phase = item.availability as number;
  return (
    <div>
      <PageHeader title={item.label} description={item.description} eyebrow={<Badge variant="outline">Planned · Phase {phase}</Badge>} />
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-accent">
            <item.icon className="size-6 text-accent-foreground" />
          </span>
          <h2 className="text-base font-semibold">This module is not available yet</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {item.label} is delivered in Phase {phase} ({PHASE_NAMES[phase]}) of the HotelSync roadmap. The underlying data
            model is already in place, so records created later will appear here with full history.
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/app">Back to dashboard</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/app/command-center">
                <CalendarRange /> View agent roadmap
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
