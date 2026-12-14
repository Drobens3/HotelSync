import { BedDouble, CalendarCheck, LayoutDashboard, ShieldCheck } from "lucide-react";

// Landing-page feature list. The Development Agent Console may propose edits to this file (marketing
// components are on its allow-list); approved changes still need a human. Keep it presentational only, because
// the console's content checks refuse network, browser-state and session APIs and most imports.
const features = [
  { icon: LayoutDashboard, title: "Live dashboard", text: "Occupancy, arrivals, departures, ADR and RevPAR for your property, calculated by the database." },
  { icon: BedDouble, title: "Rooms at a glance", text: "Every room with its floor, type and status, searchable and filterable." },
  { icon: ShieldCheck, title: "Private by design", text: "Each hotel company is its own tenant, enforced in the database, not just the screen." },
  { icon: CalendarCheck, title: "Built to grow", text: "Reservations, front desk, folios and housekeeping run on server-side workflows shared by staff and AI agents." },
];

export default function LandingFeatures() {
  return (
    <ul className="mt-14 grid gap-4 sm:grid-cols-2">
      {features.map(({ icon: Icon, title, text }) => (
        <li key={title} className="rounded-2xl border border-line bg-surface p-5">
          <Icon className="size-6 text-brand" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-muted">{text}</p>
        </li>
      ))}
    </ul>
  );
}
