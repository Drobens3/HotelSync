import { Link } from "react-router-dom";
import { Brand, Card } from "../components/ui";

interface Item {
  label: string;
  href: string;
}

const external: { title: string; items: Item[] }[] = [
  {
    title: "Claude Code and Claude API",
    items: [
      { label: "Claude Code: subagents", href: "https://code.claude.com/docs/en/sub-agents" },
      { label: "Claude Code: skills", href: "https://code.claude.com/docs/en/skills" },
      { label: "Claude API: Messages", href: "https://platform.claude.com/docs/en/api/messages" },
      { label: "Claude API: tool use", href: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview" },
    ],
  },
  {
    title: "Platform and data",
    items: [
      { label: "Supabase: Auth", href: "https://supabase.com/docs/guides/auth" },
      { label: "Supabase: securing your API (RLS)", href: "https://supabase.com/docs/guides/api/securing-your-api" },
      { label: "Netlify: file-based configuration", href: "https://docs.netlify.com/build/configure-builds/file-based-configuration" },
      { label: "Netlify: environment variables", href: "https://docs.netlify.com/build/environment-variables/overview" },
      { label: "GitHub REST API", href: "https://docs.github.com/en/rest" },
    ],
  },
  {
    title: "Weather",
    items: [
      { label: "Open-Meteo forecast API", href: "https://open-meteo.com/en/docs" },
      { label: "Open-Meteo terms and attribution (CC BY 4.0)", href: "https://open-meteo.com/en/terms" },
    ],
  },
  {
    title: "Web platform, design and security",
    items: [
      { label: "MDN: Progressive web apps", href: "https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps" },
      { label: "MDN: Making PWAs installable", href: "https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable" },
      { label: "Apple Human Interface Guidelines", href: "https://developer.apple.com/design/human-interface-guidelines/" },
      { label: "OWASP Cheat Sheet Series", href: "https://cheatsheetseries.owasp.org/" },
      { label: "Playwright", href: "https://playwright.dev/docs/intro" },
    ],
  },
];

const repoBase = "https://github.com/Drobens3/HotelSync/blob/main/";
const repoDocs: Item[] = [
  { label: "Architecture", href: `${repoBase}docs/ARCHITECTURE.md` },
  { label: "Decisions (ADRs)", href: `${repoBase}docs/DECISIONS.md` },
  { label: "Security", href: `${repoBase}docs/SECURITY.md` },
  { label: "Progress log", href: `${repoBase}docs/PROGRESS.md` },
  { label: "Research notes", href: `${repoBase}docs/research/` },
];

function LinkList({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i.href}>
          <a href={i.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-link underline">
            {i.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Public page, route /resources. */
export default function Resources() {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Link to="/" className="inline-flex min-h-11 items-center">
          <Brand />
        </Link>
        <nav aria-label="Public pages" className="flex gap-1">
          <Link to="/how-it-works" className="inline-flex min-h-11 min-w-11 items-center px-3 font-semibold">
            How it works
          </Link>
          <Link to="/login" className="inline-flex min-h-11 min-w-11 items-center px-3 font-semibold">
            Sign in
          </Link>
        </nav>
      </header>
      <main className="flex-1 space-y-5 py-8">
        <h1 className="text-3xl font-bold tracking-tight">Resources</h1>
        <p className="text-lg text-muted">The official documentation HotelSync was researched and built from.</p>
        {external.map((g) => (
          <Card key={g.title}>
            <h2 className="mb-2 text-xl font-semibold">{g.title}</h2>
            <LinkList items={g.items} />
          </Card>
        ))}
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Project documents</h2>
          <LinkList items={repoDocs} />
        </Card>
        <p className="text-sm text-muted">Weather data by Open-Meteo.com (CC BY 4.0).</p>
      </main>
      <footer className="border-t border-line py-6 text-sm text-muted">HotelSync Grand Hotel is a fictional demo property.</footer>
    </div>
  );
}
