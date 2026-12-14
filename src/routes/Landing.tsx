import { Link } from "react-router-dom";
import { Brand, LinkButton } from "../components/ui";
import LandingFeatures from "../components/marketing/LandingFeatures";
import { useAuth } from "../lib/auth";


export default function Landing() {
  const { user, loading } = useAuth();
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Brand />
        <nav aria-label="Account" className="flex items-center gap-2">
          {!loading && user ? (
            <LinkButton to="/dashboard">Open dashboard</LinkButton>
          ) : (
            <>
              <Link to="/login" className="inline-flex min-h-11 min-w-11 items-center px-3 font-semibold">
                Sign in
              </Link>
              <LinkButton to="/signup">Create account</LinkButton>
            </>
          )}
        </nav>
      </header>
      <main className="flex-1 py-10 sm:py-16">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">The property management system for modern hotels.</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted">
          HotelSync is an AI-first, multi-tenant hotel PMS. Create your hotel, load a fictional demo property with 150 rooms, and see your day on one dashboard.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          {!loading && user ? (
            <LinkButton to="/dashboard">Open dashboard</LinkButton>
          ) : (
            <>
              <LinkButton to="/signup">Create account</LinkButton>
              <LinkButton to="/login" variant="secondary">
                Sign in
              </LinkButton>
            </>
          )}
        </div>
        <LandingFeatures />
      </main>
      <footer className="flex flex-wrap items-center gap-x-6 border-t border-line py-4 text-sm text-muted">
        <Link to="/how-it-works" className="inline-flex min-h-11 items-center">How it works</Link>
        <Link to="/resources" className="inline-flex min-h-11 items-center">Resources</Link>
        <span>HotelSync Grand Hotel is a fictional demo property.</span>
      </footer>
    </div>
  );
}
