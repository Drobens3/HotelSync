"use client";

import useSWR from "swr";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { fetcher } from "@/lib/api";
import type { Plan } from "@/lib/types";
import { formatDate, formatMoney, titleCase } from "@/lib/utils";

interface SubscriptionInfo {
  subscription: { status: string; billing_interval: string; trial_ends_at: string | null; current_period_end: string | null; cancel_at_period_end: boolean } | null;
  plan: Plan | null;
  usage: { properties: number; rooms: number; users: number; enabled_agents: number };
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular text-muted-foreground">
          {used} / {limit ?? "Unlimited"}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemax={limit ?? undefined}>
        {limit ? <div className={`h-full rounded-full ${pct >= 90 ? "bg-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} /> : null}
      </div>
    </div>
  );
}

export default function SubscriptionPage() {
  const { data, error, mutate } = useSWR<SubscriptionInfo>("/subscription", fetcher as never);
  if (error) return <ErrorState message={error.message} onRetry={() => mutate()} />;
  if (!data) return <Skeleton className="h-80" />;
  const { plan, subscription, usage } = data;
  return (
    <div>
      <PageHeader title="Subscription" description="Your HotelSync plan, limits and usage. Billing for HotelSync is separate from your guests' payments." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <div>
              <CardTitle>{plan?.name ?? "No plan"}</CardTitle>
              <CardDescription>{plan?.description}</CardDescription>
            </div>
            {subscription && <Badge variant={subscription.status === "active" ? "success" : "warning"}>{titleCase(subscription.status)}</Badge>}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-2xl font-semibold">
              {plan?.monthly_price_minor != null ? (
                <>
                  {formatMoney(plan.monthly_price_minor, plan.currency)}
                  <span className="text-sm font-normal text-muted-foreground"> / month</span>
                </>
              ) : (
                "Custom pricing"
              )}
            </p>
            {subscription?.trial_ends_at && <p className="text-muted-foreground">Trial ends {formatDate(subscription.trial_ends_at, { year: "numeric" })}</p>}
            {subscription?.current_period_end && <p className="text-muted-foreground">Renews {formatDate(subscription.current_period_end, { year: "numeric" })}</p>}
            <p className="pt-2 text-xs text-muted-foreground">
              Self-service upgrades, downgrades and cancellation arrive with SaaS billing in Phase 7. Contact HotelSync to change plans meanwhile.
            </p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Usage against plan limits</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <UsageBar label="Properties" used={usage.properties} limit={plan?.max_properties ?? null} />
            <UsageBar label="Rooms" used={usage.rooms} limit={plan?.max_rooms ?? null} />
            <UsageBar label="Users" used={usage.users} limit={plan?.max_employees ?? null} />
            <UsageBar label="Enabled AI agents" used={usage.enabled_agents} limit={plan?.allowed_agents ? plan.allowed_agents.length : 15} />
            <p className="text-xs text-muted-foreground">Monthly AI credits: {plan?.monthly_ai_credits ?? "Unlimited"} (usage metering starts with the agent runtime in Phase 3).</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
