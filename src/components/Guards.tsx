import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { safeReturnPath } from "../lib/validation";
import { Alert, Button, Loading } from "./ui";

/*
 * Route guards are UX only. Authorization is enforced by RLS and the Netlify Functions.
 */

function Splash({ label = "Loading…" }: { label?: string }) {
  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center p-6">
      <Loading label={label} />
    </main>
  );
}

/** Signed-in users only; unauthenticated users go to /login and return afterwards. */
export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <Splash />;
  if (!auth.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (auth.loadError) {
    // Never treat a failed load as "no membership" (that would send users to onboarding).
    return (
      <main className="mx-auto grid min-h-screen max-w-md content-center gap-4 p-6">
        <Alert>{auth.loadError}</Alert>
        <Button onClick={() => void auth.refresh().catch(() => undefined)}>Try again</Button>
        <Button variant="secondary" onClick={() => void auth.signOut()}>
          Sign out
        </Button>
      </main>
    );
  }
  return <Outlet />;
}

/** Signed-in users with at least one organization membership; others go to /onboarding. */
export function RequireMembership() {
  const auth = useAuth();
  if (auth.memberships.length === 0) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

export function RequireSuperAdmin() {
  const auth = useAuth();
  if (!auth.isSuperAdmin) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

/** Login/sign-up pages: signed-in users are sent to where they were going (or /dashboard). */
export function PublicOnly() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <Splash />;
  if (auth.user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={safeReturnPath(from) ?? "/dashboard"} replace />;
  }
  return <Outlet />;
}
