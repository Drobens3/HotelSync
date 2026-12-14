import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Card, PageHeader, TextField } from "../components/ui";
import { AsyncView, Empty, StatusBadge } from "../components/StateViews";
import { useAuth } from "../lib/auth";
import { formatDateOnly } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { getGuest, listGuestStays, listGuests } from "../lib/ops";
import { canReadGuestData } from "../lib/roles";
import { useAsync } from "../lib/useAsync";

function NoAccess() {
  return (
    <>
      <PageHeader title="Guests" />
      <Alert tone="info">Guest records contain personal data and are not available to your role.</Alert>
    </>
  );
}

export function GuestsList() {
  const { selectedProperty, selectedOrg } = useAuth();
  const [query, setQuery] = useState("");
  const q = query.trim();
  const ok = canReadGuestData(selectedOrg?.role) && Boolean(selectedProperty);
  const list = useAsync(() => listGuests(selectedProperty!.id, q), [selectedProperty?.id, q], { enabled: ok, errorText: "We could not load the guests." });
  if (!canReadGuestData(selectedOrg?.role)) return <NoAccess />;
  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;
  const rows = list.data ?? [];
  return (
    <>
      <PageHeader title="Guests" subtitle={selectedProperty.name} />
      <div className="mb-4 max-w-md">
        <TextField label="Search by name or email" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <AsyncView loading={list.loading && !list.data} error={list.error} onRetry={list.reload} label="Loading guests…">
        {rows.length === 0 ? (
          <Empty>{q ? "No guest matches your search." : "No guests yet. Guests are added when you create a reservation."}</Empty>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <caption className="sr-only">Guests of {selectedProperty.name}</caption>
              <thead className="border-b border-line bg-surface-2">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Email</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Phone</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((g) => (
                  <tr key={g.id} data-testid="guest-row" className="border-b border-line last:border-0">
                    <th scope="row" className="px-4 py-3 text-left font-semibold">
                      <Link to={`/guests/${g.id}`} className="inline-flex min-h-11 items-center">{g.first_name} {g.last_name}</Link>
                      {g.vip && <span className="ml-2 rounded-full border border-line px-2 text-xs">VIP</span>}
                    </th>
                    <td className="px-4 py-3">{g.email ?? "—"}</td>
                    <td className="px-4 py-3">{g.phone ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AsyncView>
    </>
  );
}

export function GuestDetail() {
  const { id = "" } = useParams();
  const { selectedOrg } = useAuth();
  const ok = canReadGuestData(selectedOrg?.role);
  const g = useAsync(() => getGuest(id), [id], { enabled: ok, errorText: "We could not load this guest." });
  const stays = useAsync(() => listGuestStays(id), [id], { enabled: ok, errorText: "We could not load the stays." });
  if (!ok) return <NoAccess />;
  return (
    <>
      <PageHeader title={g.data ? `${g.data.first_name} ${g.data.last_name}` : "Guest"}>
        <Link to="/guests" className="inline-flex min-h-11 items-center">Back to guests</Link>
      </PageHeader>
      <AsyncView loading={g.loading && !g.data} error={g.error} onRetry={g.reload} label="Loading guest…">
        {!g.data ? (
          <Alert tone="warn">This guest was not found.</Alert>
        ) : (
          <div className="space-y-6">
            <Card>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-muted">Email</dt><dd className="font-medium">{g.data.email ?? "—"}</dd></div>
                <div><dt className="text-muted">Phone</dt><dd className="font-medium">{g.data.phone ?? "—"}</dd></div>
                <div><dt className="text-muted">VIP</dt><dd className="font-medium">{g.data.vip ? "Yes" : "No"}</dd></div>
                {g.data.notes && <div className="sm:col-span-3"><dt className="text-muted">Notes</dt><dd>{g.data.notes}</dd></div>}
              </dl>
            </Card>
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Stays</h2>
              <AsyncView loading={stays.loading && !stays.data} error={stays.error} onRetry={stays.reload} label="Loading stays…">
                {(stays.data ?? []).length === 0 ? (
                  <p className="text-muted">No stays yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[32rem] text-left text-sm">
                      <caption className="sr-only">Stays of this guest</caption>
                      <thead className="border-b border-line bg-surface-2">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">Reservation</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Stay</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                          <th scope="col" className="px-3 py-2 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(stays.data ?? []).map((s) => (
                          <tr key={s.id} className="border-b border-line last:border-0">
                            <th scope="row" className="px-3 py-2 text-left font-semibold"><Link to={`/reservations/${s.id}`} className="inline-flex min-h-11 items-center">{s.confirmation_code}</Link></th>
                            <td className="whitespace-nowrap px-3 py-2">{formatDateOnly(s.check_in)} → {formatDateOnly(s.check_out)}</td>
                            <td className="px-3 py-2"><StatusBadge status={s.status} /></td>
                            <td className="px-3 py-2 text-right tabular-nums">{formatMoney(s.total_minor, s.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AsyncView>
            </Card>
          </div>
        )}
      </AsyncView>
    </>
  );
}
