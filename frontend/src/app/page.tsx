import {
  ArrowRight,
  BedDouble,
  Bot,
  Building2,
  CalendarDays,
  Check,
  ClipboardCheck,
  Gauge,
  Layers,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { AgentIcon } from "@/components/agents/agent-icon";
import { DemoForm } from "@/components/marketing/demo-form";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/types";
import { formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface PublicAgent {
  key: string;
  name: string;
  department: string;
  icon: string;
  description: string;
  implementation_status: string;
  planned_phase: number;
}

async function load<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${process.env.API_INTERNAL_URL ?? "http://localhost:8000"}/api/v1${path}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const FEATURES = [
  { icon: CalendarDays, title: "Reservations & front desk", text: "Availability, bookings, check-in and check-out workflows with database-enforced protection against double bookings." },
  { icon: BedDouble, title: "Rooms & housekeeping", text: "Occupancy, cleanliness and maintenance tracked separately, so every room's real state is always clear." },
  { icon: Receipt, title: "Folios & finance", text: "Integer-precision money, append-only ledgers and idempotent postings that auditors can trust." },
  { icon: Gauge, title: "Live performance", text: "Occupancy, ADR, RevPAR and revenue computed from your records, with documented metric definitions." },
  { icon: Building2, title: "Multi-property", text: "Run one boutique hotel or a whole portfolio with property switching and organization-level views." },
  { icon: ShieldCheck, title: "Security by design", text: "Tenant isolation enforced in the database, role-based access, MFA and a complete audit trail." },
];

const STEPS = [
  { icon: Layers, title: "Connect your property", text: "Set up rooms, rates and staff roles. Every hotel's data is isolated from every other tenant." },
  { icon: Bot, title: "Configure your agents", text: "Choose each agent's automation mode — manual, assisted or autonomous — and which tools it may use." },
  { icon: UserCheck, title: "Stay in control", text: "Agents act only through validated backend workflows. Sensitive actions wait for a human approval." },
  { icon: ClipboardCheck, title: "Review everything", text: "Every action, by a person or an agent, lands in an immutable activity log." },
];

const FAQ = [
  {
    q: "Are all 15 AI agents available today?",
    a: "Not yet. HotelSync is released in phases. The platform foundation — properties, dashboard, security and the agent control center — is available now. The Management, Front Desk, Reservation, Housekeeping, Billing and Communication agents arrive next, followed by the remaining nine.",
  },
  {
    q: "Can an AI agent make a refund or change prices on its own?",
    a: "No. Refunds, financial adjustments, large discounts, major pricing changes, data exports and permission changes always require human approval, and the backend independently re-validates every action an agent proposes.",
  },
  {
    q: "What happens if the AI provider is unavailable?",
    a: "Core hotel operations keep working manually. Agents use the same backend workflows as your staff, so nothing depends on the AI being online.",
  },
  {
    q: "How is our data kept separate from other hotels?",
    a: "Every record carries your organization's identifier and PostgreSQL row-level security policies enforce isolation in the database itself, in addition to the API's authorization checks.",
  },
  {
    q: "Do you store guests' card numbers?",
    a: "No. Card data is handled by the payment provider; HotelSync keeps only provider references and the last four digits.",
  },
  {
    q: "Can we try it before committing?",
    a: "Yes — every new organization starts with a free trial. You can also request a guided demo.",
  },
];

function PlanCard({ plan, featured }: { plan: Plan; featured: boolean }) {
  const limit = (n: number | null, unit: string) => (n == null ? `Unlimited ${unit}` : `Up to ${n} ${unit}`);
  const items = [
    limit(plan.max_properties, plan.max_properties === 1 ? "property" : "properties"),
    limit(plan.max_rooms, "rooms"),
    limit(plan.max_employees, "staff accounts"),
    plan.allowed_agents ? `${plan.allowed_agents.length} core AI agents` : "All 15 AI agents",
    plan.monthly_ai_credits == null ? "Custom AI usage" : `${plan.monthly_ai_credits.toLocaleString()} AI credits / month`,
    `${String(plan.features.reports ?? "standard").replace(/^\w/, (c) => c.toUpperCase())} reporting`,
  ];
  return (
    <div className={`flex flex-col rounded-xl border bg-card p-6 ${featured ? "border-primary shadow-lg shadow-primary/10" : ""}`}>
      <p className="text-sm font-semibold">{plan.name}</p>
      <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.description}</p>
      <p className="mt-4 text-3xl font-semibold tracking-tight">
        {plan.monthly_price_minor != null ? (
          <>
            {formatMoney(plan.monthly_price_minor, plan.currency).replace(/\.00$/, "")}
            <span className="text-sm font-normal text-muted-foreground"> / month</span>
          </>
        ) : (
          "Let's talk"
        )}
      </p>
      <ul className="mt-5 flex-1 space-y-2 text-sm">
        {items.map((i) => (
          <li key={i} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-teal" /> {i}
          </li>
        ))}
      </ul>
      <Button className="mt-6" variant={featured ? "default" : "outline"} asChild>
        {plan.monthly_price_minor != null ? (
          <Link href="/sign-up">Start {plan.trial_days}-day free trial</Link>
        ) : (
          <a href="#demo">Contact sales</a>
        )}
      </Button>
    </div>
  );
}

export default async function LandingPage() {
  const [plans, agents] = await Promise.all([load<Plan[]>("/public/plans"), load<PublicAgent[]>("/public/agents")]);
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.10),transparent_60%)]" />
          <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-20 text-center sm:pt-28">
            <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 text-teal" /> One Platform. Multiple AI Agents. Seamless Hospitality.
            </p>
            <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
              The Intelligent Operating System for Modern Hotels.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
              Automate hotel operations with specialized AI agents that work together to manage reservations, guest
              experiences, housekeeping, finances, and more.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button size="lg" asChild>
                <Link href="/sign-up">
                  Get Started <ArrowRight />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#demo">Request a Demo</a>
              </Button>
            </div>
          </div>
        </section>

        {/* Product overview */}
        <section id="product" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-primary">Product overview</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">A complete property management system, built AI-first</h2>
            <p className="mt-3 text-muted-foreground">
              HotelSync combines the operational core every hotel needs with a team of AI agents that use the same
              validated workflows as your staff — never shortcuts around them.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-lg border bg-card p-5">
                <f.icon className="size-5 text-primary" />
                <p className="mt-3 font-medium">{f.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Agents */}
        <section id="agents" className="scroll-mt-16 border-y bg-card/50">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-primary">AI agent showcase</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Fifteen specialists, one coordinated team</h2>
              <p className="mt-3 text-muted-foreground">
                The Management Agent delegates to department agents, each with its own role, tools and permissions. Agents
                roll out in phases — see the FAQ for availability.
              </p>
            </div>
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(agents ?? []).map((a) => (
                <div key={a.key} className="flex gap-3 rounded-lg border bg-card p-4">
                  <AgentIcon name={a.icon} />
                  <div>
                    <p className="text-sm font-medium">{a.name}</p>
                    <p className="text-xs text-muted-foreground">{a.department}</p>
                    <p className="mt-1.5 text-[13px] text-muted-foreground">{a.description}</p>
                  </div>
                </div>
              ))}
              {!agents && <p className="text-sm text-muted-foreground">Agent catalog is temporarily unavailable.</p>}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <p className="text-sm font-medium text-primary">How HotelSync works</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Automation with humans firmly in charge</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-lg border bg-card p-5">
                <span className="text-xs font-medium text-muted-foreground">Step {i + 1}</span>
                <s.icon className="mt-3 size-5 text-teal" />
                <p className="mt-3 font-medium">{s.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Benefits */}
        <section className="border-y bg-navy text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-3">
            {[
              { title: "Less manual work", text: "Agents take on repetitive coordination — room readiness, confirmations, follow-ups — so staff can focus on guests." },
              { title: "Fewer errors", text: "Deterministic calculations and database constraints catch the mistakes that slip through spreadsheets and sticky notes." },
              { title: "Real-time insight", text: "Managers see revenue, occupancy and operational issues as they happen, from data rather than estimates." },
            ].map((b) => (
              <div key={b.title}>
                <p className="text-lg font-semibold">{b.title}</p>
                <p className="mt-2 text-sm text-slate-300">{b.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <div className="text-center">
            <p className="text-sm font-medium text-primary">Subscription plans</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">Plans that grow with your hotels</h2>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {plans?.length ? (
              plans.map((p, i) => <PlanCard key={p.key} plan={p} featured={i === 1} />)
            ) : (
              <p className="text-center text-sm text-muted-foreground md:col-span-3">Pricing is temporarily unavailable. Please contact us.</p>
            )}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-16 border-t bg-card/50">
          <div className="mx-auto max-w-3xl px-5 py-20">
            <h2 className="text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
            <div className="mt-8 divide-y rounded-lg border bg-card">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5 py-4">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">
                    <span className="flex items-center justify-between gap-4">
                      {f.q}
                      <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                    </span>
                  </summary>
                  <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Demo + contact */}
        <section className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-2">
          <div id="demo" className="scroll-mt-16">
            <h2 className="text-2xl font-semibold tracking-tight">Request a demo</h2>
            <p className="mb-5 mt-2 text-sm text-muted-foreground">See HotelSync with your own operations in mind.</p>
            <DemoForm kind="demo" />
          </div>
          <div id="contact" className="scroll-mt-16">
            <h2 className="text-2xl font-semibold tracking-tight">Contact us</h2>
            <p className="mb-5 mt-2 text-sm text-muted-foreground">Questions about HotelSync, security or partnerships.</p>
            <DemoForm kind="contact" />
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Lock className="size-3.5" /> We only use your details to respond to this request.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
