import {
  Activity,
  BarChart3,
  BedDouble,
  Bell,
  Bot,
  Boxes,
  Building2,
  CalendarDays,
  ConciergeBell,
  CreditCard,
  FileBarChart,
  HeartHandshake,
  LayoutDashboard,
  MapPinned,
  MoonStar,
  Plug,
  Receipt,
  Settings,
  ShieldCheck,
  Sparkles,
  SprayCan,
  TrendingUp,
  UserRound,
  UsersRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** "live" = implemented; a number = roadmap phase that delivers it. */
  availability: "live" | number;
  description: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/app", icon: LayoutDashboard, availability: "live", description: "Real-time operations overview" },
      { label: "AI Command Center", href: "/app/command-center", icon: Sparkles, availability: "live", description: "Agent network, controls and the Management Agent" },
    ],
  },
  {
    title: "Guest Operations",
    items: [
      { label: "Front Desk", href: "/app/front-desk", icon: ConciergeBell, availability: 2, description: "Arrivals, departures, check-in and check-out workflows" },
      { label: "Reservations", href: "/app/reservations", icon: CalendarDays, availability: 2, description: "Create, modify and cancel reservations; calendar planning" },
      { label: "Guests", href: "/app/guests", icon: UserRound, availability: 2, description: "Guest profiles, history, preferences and privacy controls" },
      { label: "Rooms", href: "/app/rooms", icon: BedDouble, availability: "live", description: "Room board with occupancy, housekeeping and maintenance status" },
      { label: "Concierge", href: "/app/concierge", icon: MapPinned, availability: 5, description: "Guest requests and curated recommendations" },
      { label: "Guest Relations", href: "/app/guest-relations", icon: HeartHandshake, availability: 6, description: "Complaints, feedback and service recovery" },
    ],
  },
  {
    title: "Hotel Operations",
    items: [
      { label: "Housekeeping", href: "/app/housekeeping", icon: SprayCan, availability: 2, description: "Cleaning tasks, assignments and inspections" },
      { label: "Maintenance", href: "/app/maintenance", icon: Wrench, availability: 6, description: "Tickets, preventive maintenance and assets" },
      { label: "Inventory", href: "/app/inventory", icon: Boxes, availability: 6, description: "Stock levels, suppliers and purchase orders" },
      { label: "Staff Management", href: "/app/staff", icon: UsersRound, availability: 6, description: "Schedules, shifts and workloads" },
    ],
  },
  {
    title: "Finance",
    items: [
      { label: "Billing", href: "/app/billing", icon: Receipt, availability: 4, description: "Folios, invoices, taxes and fees" },
      { label: "Payments", href: "/app/payments", icon: Wallet, availability: 4, description: "Payments, deposits, refunds and reconciliation" },
      { label: "Revenue Management", href: "/app/revenue", icon: TrendingUp, availability: 4, description: "Rates, demand and pricing recommendations" },
      { label: "Night Audit", href: "/app/night-audit", icon: MoonStar, availability: 4, description: "End-of-day close and business date roll" },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { label: "AI Agents", href: "/app/agents", icon: Bot, availability: "live", description: "Configure and monitor the 15 AI agents" },
      { label: "Analytics", href: "/app/analytics", icon: BarChart3, availability: 6, description: "Interactive analytics and natural-language questions" },
      { label: "Reports", href: "/app/reports", icon: FileBarChart, availability: 6, description: "Scheduled and exportable reports (CSV, Excel, PDF)" },
      { label: "Activity Logs", href: "/app/activity-logs", icon: Activity, availability: "live", description: "Audit trail of every human and agent action" },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Properties", href: "/app/properties", icon: Building2, availability: "live", description: "Hotels in your organization" },
      { label: "Users and Roles", href: "/app/users", icon: ShieldCheck, availability: 7, description: "Invite staff and manage role-based access" },
      { label: "Integrations", href: "/app/integrations", icon: Plug, availability: 7, description: "Payments, messaging, channels and other systems" },
      { label: "Notifications", href: "/app/notifications", icon: Bell, availability: "live", description: "Your notifications" },
      { label: "Subscription", href: "/app/subscription", icon: CreditCard, availability: "live", description: "Plan, limits and usage" },
      { label: "Settings", href: "/app/settings", icon: Settings, availability: "live", description: "Account and security settings" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV.flatMap((s) => s.items);

export function findNavItem(pathname: string): NavItem | undefined {
  return [...ALL_NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((i) => (i.href === "/app" ? pathname === "/app" : pathname === i.href || pathname.startsWith(`${i.href}/`)));
}
