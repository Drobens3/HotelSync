import { NavLink, Outlet } from "react-router-dom";
import clsx from "clsx";
import { LayoutDashboard, BedDouble, Settings, ShieldCheck, LogOut, ConciergeBell, CalendarDays, Users, SprayCan, Bot, Terminal, Wrench, Package, CalendarClock, BarChart3, type LucideIcon } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Brand } from "./ui";
import { OfflineBanner } from "./OfflineBanner";
import { UpdateToast } from "./UpdateToast";
import { canReadForecast, canReadGuestData } from "../lib/roles";
import { hotelAgentsLoader } from "../lib/optionalRoutes";
import type { MemberRole } from "../lib/types";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Navigation by role. Only built features are listed (docs/ARCHITECTURE.md section 7).
 * Guest-data screens (front desk, reservations, guests) are hidden from roles without PII access (ADR-014).
 */
export function navItems(isSuperAdmin: boolean, role?: MemberRole | null, hotelAgentsAvailable: boolean = Boolean(hotelAgentsLoader)): NavItem[] {
  const items: NavItem[] = [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard }];
  if (canReadGuestData(role)) {
    items.push(
      { to: "/front-desk", label: "Front Desk", icon: ConciergeBell },
      { to: "/reservations", label: "Reservations", icon: CalendarDays },
      { to: "/guests", label: "Guests", icon: Users },
    );
  }
  items.push({ to: "/housekeeping", label: "Housekeeping", icon: SprayCan }, { to: "/rooms", label: "Rooms", icon: BedDouble });
  items.push(
    { to: "/maintenance", label: "Maintenance", icon: Wrench },
    { to: "/inventory", label: "Inventory", icon: Package },
    { to: "/shifts", label: "Shifts", icon: CalendarClock },
  );
  if (canReadForecast(role)) items.push({ to: "/reports", label: "Reports", icon: BarChart3 });
  if (hotelAgentsAvailable) items.push({ to: "/hotel-agents", label: "Hotel Agents", icon: Bot });
  items.push({ to: "/settings", label: "Settings", icon: Settings });
  if (isSuperAdmin) items.push({ to: "/admin", label: "Admin", icon: ShieldCheck }, { to: "/agents", label: "Dev Agents", icon: Terminal });
  return items;
}

function Switcher() {
  const { memberships, selectedOrg, properties, selectedProperty, selectOrg, selectProperty } = useAuth();
  const multiOrg = memberships.length > 1;
  const multiProp = properties.length > 1;
  const selectCls = "min-h-11 w-full rounded-xl border border-control bg-surface px-3 text-sm text-fg";
  if (!multiOrg && !multiProp) {
    return selectedProperty ? (
      <p className="px-1 text-sm text-muted">
        <span className="sr-only">Current property: </span>
        {selectedProperty.name}
      </p>
    ) : null;
  }
  return (
    <div className="space-y-2">
      {multiOrg && (
        <label className="block text-xs font-medium text-muted">
          Organization
          <select className={selectCls} value={selectedOrg?.organization_id} onChange={(e) => selectOrg(e.target.value)}>
            {memberships.map((m) => (
              <option key={m.organization_id} value={m.organization_id}>
                {m.organization_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {multiProp && (
        <label className="block text-xs font-medium text-muted">
          Property
          <select className={selectCls} value={selectedProperty?.id} onChange={(e) => selectProperty(e.target.value)}>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function SignOut({ className }: { className?: string }) {
  const { signOut } = useAuth();
  return (
    <button
      type="button"
      onClick={() => void signOut()}
      className={clsx("inline-flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-fg hover:bg-surface-2", className)}
    >
      <LogOut className="size-5" aria-hidden="true" />
      <span>Sign out</span>
    </button>
  );
}

export function AppShell() {
  const { isSuperAdmin, profile, user, selectedOrg } = useAuth();
  const items = navItems(isSuperAdmin, selectedOrg?.role);
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    clsx(
      "flex min-h-11 items-center gap-3 rounded-xl px-3 text-base font-medium no-underline",
      isActive ? "bg-brand-soft text-brand-soft-fg" : "text-fg hover:bg-surface-2",
    );
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr]">
      {/* Desktop sidebar: navigation layer, glass */}
      <aside className="glass sticky top-0 hidden h-screen flex-col gap-4 border-r p-4 lg:flex" aria-label="Sidebar">
        <Brand />
        <Switcher />
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={linkCls}>
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-1 border-t border-[var(--glass-border)] pt-3">
          <p className="truncate px-1 text-sm text-muted">{profile?.display_name || user?.email}</p>
          <SignOut />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile top bar: navigation layer, glass */}
        <OfflineBanner />
        <header className="glass sticky top-0 z-10 flex items-center justify-between gap-3 border-b px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:hidden">
          <Brand />
          <SignOut />
        </header>
        <div className="px-4 pt-3 lg:hidden">
          <Switcher />
        </div>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 lg:p-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      <UpdateToast />
      {/* Mobile bottom tab bar: navigation layer, glass; scrolls sideways when there are many items */}
      <nav aria-label="Main" className="glass fixed inset-x-0 bottom-0 z-10 flex overflow-x-auto border-t pb-[env(safe-area-inset-bottom)] lg:hidden">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              clsx("flex min-h-14 min-w-[4.75rem] flex-1 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium no-underline", isActive ? "text-brand-soft-fg" : "text-muted")
            }
          >
            <Icon className="size-6" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
