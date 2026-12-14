import { BedDouble, CalendarCheck, LayoutDashboard, ShieldCheck, type LucideIcon } from "lucide-react";
import content from "../../public/content/landing-features.json";

// Landing-page feature list. The words live in public/content/landing-features.json, which the Development Agent
// Console may propose edits to (data only, checked, diff-previewed and approved by a human). This component is
// deliberately NOT on the console allow-list (Vera F1): no console-editable code runs in the signed-in browser.
// The data is validated here and rendered as plain text, so a bad edit can only change or hide words.

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  rooms: BedDouble,
  privacy: ShieldCheck,
  workflows: CalendarCheck,
};

export interface Feature {
  icon: LucideIcon;
  title: string;
  text: string;
}

const MAX_FEATURES = 8;
const MAX_TITLE = 60;
const MAX_TEXT = 240;

export function parseFeatures(data: unknown): Feature[] {
  const list = (data as { features?: unknown } | null)?.features;
  if (!Array.isArray(list)) return [];
  const out: Feature[] = [];
  for (const item of list.slice(0, MAX_FEATURES)) {
    if (!item || typeof item !== "object") continue;
    const { icon, title, text } = item as Record<string, unknown>;
    if (typeof title !== "string" || typeof text !== "string") continue;
    const t = title.trim();
    const x = text.trim();
    if (!t || !x || t.length > MAX_TITLE || x.length > MAX_TEXT) continue;
    out.push({ icon: typeof icon === "string" && Object.hasOwn(ICONS, icon) ? ICONS[icon] : LayoutDashboard, title: t, text: x });
  }
  return out;
}

const features = parseFeatures(content);

export default function LandingFeatures() {
  if (features.length === 0) return null;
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
