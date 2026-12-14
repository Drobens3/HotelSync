import { Outlet } from "react-router-dom";
import { Alert, PageHeader } from "./ui";
import { useAuth } from "../lib/auth";
import type { MemberRole } from "../lib/types";

/** UX-only role gate. The database (RLS + RPC checks) is what actually protects the data. */
export function RequireRoles({ roles }: { roles: MemberRole[] }) {
  const { selectedOrg } = useAuth();
  if (!selectedOrg || !roles.includes(selectedOrg.role)) {
    return (
      <>
        <PageHeader title="Not available" />
        <Alert tone="info">Your role does not have access to this screen.</Alert>
      </>
    );
  }
  return <Outlet />;
}
