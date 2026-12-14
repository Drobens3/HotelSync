import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, LinkButton, PageHeader, SelectField, TextField } from "../components/ui";
import { AsyncView, Empty, StatusBadge, guestName } from "../components/StateViews";
import { useAuth } from "../lib/auth";
import { formatDateOnly } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { listReservations } from "../lib/ops";
import { canOperateFrontDesk } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import { RESERVATION_STATUSES, type ReservationStatus } from "../lib/types";
import { RES_STATUS_LABEL } from "../components/StateViews";

export default function ReservationsPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const propertyId = selectedProperty?.id ?? "";
  const [status, setStatus] = useState<ReservationStatus | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const q = query.trim();

  const list = useAsync(
    () => listReservations(propertyId, { status, from: from || undefined, to: to || undefined, q: q.length >= 2 ? q : undefined, limit: 200 }),
    [propertyId, status, from, to, q.length >= 2 ? q : ""],
    { enabled: Boolean(propertyId), errorText: "We could not load the reservations." },
  );

  if (!selectedProperty) {
    return (
      <>
        <PageHeader title="Reservations" />
        <Card>This organization has no properties yet.</Card>
      </>
    );
  }
  const rows = list.data ?? [];

  return (
    <>
      <PageHeader title="Reservations" subtitle={selectedProperty.name}>
        {canOperateFrontDesk(selectedOrg?.role) && <LinkButton to="/reservations/new">New reservation</LinkButton>}
      </PageHeader>
      <form className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filter reservations" onSubmit={(e) => e.preventDefault()}>
        <TextField label="Search guest or confirmation code" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as ReservationStatus | "all")}>
          <option value="all">All statuses</option>
          {RESERVATION_STATUSES.map((s) => (
            <option key={s} value={s}>{RES_STATUS_LABEL[s]}</option>
          ))}
        </SelectField>
        <TextField label="Arrival from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="Arrival to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </form>
      <AsyncView loading={list.loading && !list.data} error={list.error} onRetry={list.reload} label="Loading reservations…">
        {rows.length === 0 ? (
          <Empty>No reservations match these filters.</Empty>
        ) : (
          <>
            <p className="mb-2 text-sm text-muted" role="status" data-testid="reservation-count">
              Showing {rows.length}{rows.length === 200 ? "+ (first 200)" : ""} reservations
            </p>
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <caption className="sr-only">Reservations of {selectedProperty.name}</caption>
                <thead className="border-b border-line bg-surface-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Guest</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Confirmation</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Stay</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} data-testid="reservation-row" className="border-b border-line last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-semibold">
                        <Link to={`/reservations/${r.id}`} className="inline-flex min-h-11 items-center">{guestName(r.guest)}</Link>
                      </th>
                      <td className="px-4 py-3">{r.confirmation_code}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatDateOnly(r.check_in)} → {formatDateOnly(r.check_out)}</td>
                      <td className="px-4 py-3">{r.room_number ?? <span className="text-muted">{r.type_code ?? "Unassigned"}</span>}</td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(r.total_minor, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AsyncView>
    </>
  );
}
