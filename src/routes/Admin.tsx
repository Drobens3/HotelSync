import { ShieldCheck } from "lucide-react";
import { Card, PageHeader } from "../components/ui";
import { useAuth } from "../lib/auth";

export default function Admin() {
  const { profile, user } = useAuth();
  return (
    <>
      <PageHeader title="Administration" />
      <Card>
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-brand" aria-hidden="true" />
          <div className="space-y-2">
            <p data-testid="admin-role">
              Signed in as <strong>{profile?.display_name || user?.email}</strong> with the platform role <strong>super administrator</strong>.
            </p>
            <p className="text-muted">The Development Agent Console arrives in Phase 6.</p>
            <p className="text-sm text-muted">This page only reflects your role for display. Access is always enforced on the server and in the database, never by this screen.</p>
          </div>
        </div>
      </Card>
    </>
  );
}
