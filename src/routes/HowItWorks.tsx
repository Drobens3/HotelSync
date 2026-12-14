import { Link } from "react-router-dom";
import { Brand, Card } from "../components/ui";

const roles = [
  ["owner", "Full control of the hotel company"],
  ["manager", "Runs day-to-day operations"],
  ["front_desk", "Arrivals, departures and rooms"],
  ["housekeeping", "Room status and cleaning"],
  ["accountant", "Financial views"],
  ["viewer", "Read-only access"],
] as const;

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** Public page, route /how-it-works. Statements are labelled "Available now" or "Planned" to match the code. */
export default function HowItWorks() {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Link to="/" className="inline-flex min-h-11 items-center">
          <Brand />
        </Link>
        <nav aria-label="Public pages" className="flex gap-1">
          <Link to="/resources" className="inline-flex min-h-11 min-w-11 items-center px-3 font-semibold">
            Resources
          </Link>
          <Link to="/login" className="inline-flex min-h-11 min-w-11 items-center px-3 font-semibold">
            Sign in
          </Link>
        </nav>
      </header>
      <main className="flex-1 space-y-5 py-8">
        <h1 className="text-3xl font-bold tracking-tight">How HotelSync works</h1>
        <p className="text-lg text-muted">
          HotelSync is an AI-first, multi-tenant hotel property management system. The demo property, HotelSync Grand Hotel, is fictional; no real guest data is used.
        </p>

        <Section id="what" title="What it does">
          <p>
            <strong>Available now:</strong> create a hotel, optionally load the fictional demo property (150 rooms), and see occupancy, arrivals, departures, ADR and RevPAR on a dashboard, plus a searchable room list with room status.
          </p>
          <p>
            <strong>Planned:</strong> reservations, front desk and housekeeping workflows, the hotel operations agents and weather on the dashboard.
          </p>
        </Section>

        <Section id="tenancy" title="Every hotel is its own tenant">
          <p>
            Each hotel company is a separate tenant. Isolation is enforced in the database with row-level security, and again in the server functions, so hiding something on screen is never the only protection. A user only ever sees data for hotels they belong to.
          </p>
          <h3 className="font-semibold">Roles inside a hotel</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {roles.map(([name, text]) => (
              <li key={name} className="rounded-xl border border-line bg-surface-2 p-3">
                <code className="font-semibold">{name}</code>
                <span className="block text-sm text-muted">{text}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            One platform administrator (super_admin) exists, promoted manually by the owner of the platform. That role never grants access to a hotel's guest data.
          </p>
        </Section>

        <Section id="agents" title="Two separate AI agent teams">
          <h3 className="font-semibold">Team A: development agents (Claude Code)</h3>
          <p>
            Fifteen specialised Claude Code subagents design, build and review HotelSync itself. They only see the repository and documents, never guest data. <strong>Planned:</strong> an admin-only console where an agent proposes a change, a human super administrator approves that exact proposal, and only then is it committed to GitHub, which triggers a Netlify redeploy. Approvals are single-use and expire.
          </p>
          <h3 className="font-semibold">Team B: hotel operations agents</h3>
          <p>
            <strong>Planned:</strong> agents that help run a hotel inside the app, working only with that hotel's data through audited, permission-checked tools. They never get GitHub or deployment tools, and guest messages are treated as untrusted data that can never grant permissions.
          </p>
          <p className="text-sm text-muted">Neither team is available in the app yet; the development team is working on the repository today.</p>
        </Section>

        <Section id="weather" title="Weather">
          <p>
            <strong>Planned:</strong> the dashboard will show local forecasts from the free Open-Meteo API, fetched by the server and cached. Weather data by Open-Meteo.com (CC BY 4.0).
          </p>
        </Section>

        <Section id="install" title="Install HotelSync on your phone">
          <p>HotelSync is a progressive web app. Installing it adds an icon to your home screen and opens it full screen.</p>
          <h3 className="font-semibold">iPhone or iPad (iOS 16.4 or later)</h3>
          <ol className="list-decimal space-y-1 pl-6">
            <li>Open HotelSync in Safari.</li>
            <li>Tap the Share button.</li>
            <li>Choose Add to Home Screen, then tap Add.</li>
          </ol>
          <h3 className="font-semibold">Android (Chrome)</h3>
          <ol className="list-decimal space-y-1 pl-6">
            <li>Open HotelSync in Chrome.</li>
            <li>Accept the install prompt if it appears, or open the menu (three dots) and choose Install app.</li>
            <li>Confirm. HotelSync appears with your other apps.</li>
          </ol>
          <h3 className="font-semibold">What works offline</h3>
          <p>
            Only the app shell and an offline page are stored on the device. Hotel data, sign-in tokens and AI conversations are never cached, so while you are offline you can open the app but changes cannot be saved. A banner tells you when you are offline.
          </p>
          <p className="text-sm text-muted">Install steps were written from the platform documentation; they have not been tested on a physical iPhone yet.</p>
        </Section>

        <p>
          <Link to="/resources" className="font-semibold text-link underline">
            Documentation we used
          </Link>
        </p>
      </main>
      <footer className="border-t border-line py-6 text-sm text-muted">HotelSync Grand Hotel is a fictional demo property.</footer>
    </div>
  );
}
