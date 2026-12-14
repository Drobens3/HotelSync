import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Card, PageHeader, TextField } from "../components/ui";
import { AsyncView, Empty, StatusBadge, guestName } from "../components/StateViews";
import { ReservationActions } from "../components/ReservationActions";
import { useAuth } from "../lib/auth";
import { formatDateOnly, todayInTimeZone } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { fetchBalances, listReservations } from "../lib/ops";
import { canOperateFrontDesk } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import type { MemberRole, ReservationRow } from "../lib/types";

interface Loaded {
  arrivals: ReservationRow[];
  departures: ReservationRow[];
  inHouse: ReservationRow[];
  balances: Record<string, number>;
}

function ReservationTable({
  title, rows, emptyText, role, propertyId, businessDate, balances, onDone, showBalance, testId,
}: {
  title: string; rows: ReservationRow[]; emptyText: string; role: MemberRole | undefined; propertyId: string; businessDate: string;
  balances: Record<string, number>; onDone: (m: string) => void; showBalance?: boolean; testId: string;
}) {
  const headingId = `${testId}-h`;
  return (
    <section aria-labelledby={headingId} data-testid={testId} className="space-y-2">
      <h2 id={headingId} className="text-lg font-semibold">
        {title} <span className="text-muted">({rows.length})</span>
      </h2>
      {rows.length === 0 ? (
        <Empty>{emptyText}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b border-line bg-surface-2">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Guest</th>
                <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                {showBalance && <th scope="col" className="px-4 py-3 text-right font-semibold">Balance</th>}
                <th scope="col" className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const bal = balances[r.id];
                return (
                  <tr key={r.id} data-testid="fd-row" className="border-b border-line align-top last:border-0">
                    <th scope="row" className="px-4 py-3 text-left font-semibold">
                      <Link to={`/reservations/${r.id}`} className="inline-flex min-h-11 items-center">
                        {guestName(r.guest)}
                      </Link>
                      <div className="text-xs font-normal text-muted">
                        {r.confirmation_code} · {formatDateOnly(r.check_in)} → {formatDateOnly(r.check_out)} · {r.type_name ?? "Room"}
                      </div>
                    </th>
                    <td className="px-4 py-3">{r.room_number ?? <span className="text-muted">Unassigned</span>}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    {showBalance && (
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums" data-testid="fd-balance">
                        {bal === undefined ? "—" : formatMoney(bal, r.currency)}
                      </td>
                    )}
                    <td className="space-y-2 px-4 py-3">
                      {showBalance && (
                        <Link to={`/reservations/${r.id}`} className="inline-flex min-h-11 items-center font-semibold">
                          View folio<span className="sr-only"> of {guestName(r.guest)}</span>
                        </Link>
                      )}
                      <ReservationActions reservation={r} role={role} propertyId={propertyId} businessDate={businessDate} balanceMinor={bal} onDone={onDone} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function FrontDeskPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const propertyId = selectedProperty?.id ?? "";
  const businessDate = useMemo(() => todayInTimeZone(selectedProperty?.timezone ?? "UTC"), [selectedProperty?.timezone]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const q = query.trim();

  const board = useAsync<Loaded>(
    async () => {
      const [arrivals, departures, inHouse] = await Promise.all([
        listReservations(propertyId, { checkInOn: businessDate, statuses: ["pending", "confirmed", "checked_in"] }),
        listReservations(propertyId, { checkOutOn: businessDate, statuses: ["checked_in", "checked_out"] }),
        listReservations(propertyId, { statuses: ["checked_in"], limit: 500 }),
      ]);
      const balances = await fetchBalances([...new Set([...departures, ...inHouse].map((r) => r.id))]);
      return { arrivals, departures, inHouse, balances };
    },
    [propertyId, businessDate],
    { enabled: Boolean(propertyId), errorText: "We could not load the front desk." },
  );
  const search = useAsync(
    async () => {
      const rows = await listReservations(propertyId, { q, limit: 50 });
      return { rows, balances: await fetchBalances(rows.filter((r) => r.status === "checked_in").map((r) => r.id)) };
    },
    [propertyId, q],
    { enabled: Boolean(propertyId) && q.length >= 2, errorText: "The search failed." },
  );

  if (!selectedProperty) {
    return (
      <>
        <PageHeader title="Front desk" />
        <Card>This organization has no properties yet.</Card>
      </>
    );
  }

  const done = (m: string) => {
    setNotice(m);
    board.reload();
    if (q.length >= 2) search.reload();
  };
  const common = { role, propertyId, businessDate, onDone: done };

  return (
    <>
      <PageHeader title="Front desk" subtitle={`${selectedProperty.name} · business date ${formatDateOnly(businessDate)} (${selectedProperty.timezone})`} />
      {!canOperateFrontDesk(role) && <Alert tone="info" className="mb-4">You can view the front desk but not change reservations with your role.</Alert>}
      {notice && (
        <div className="mb-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}
      <div className="mb-6 max-w-md">
        <TextField label="Search by guest name or confirmation code" type="search" placeholder="e.g. Rivera or HS-1A2B3C4D" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {q.length >= 2 ? (
        <section aria-label="Search results" className="space-y-2">
          <AsyncView loading={search.loading && !search.data} error={search.error} onRetry={search.reload} label="Searching…">
            <ReservationTable title={`Search results for "${q}"`} rows={search.data?.rows ?? []} emptyText="No reservation matches your search." balances={search.data?.balances ?? {}} showBalance testId="fd-search" {...common} />
          </AsyncView>
        </section>
      ) : (
        <AsyncView loading={board.loading && !board.data} error={board.error} onRetry={board.reload} label="Loading front desk…">
          {board.data && (
            <div className="space-y-8">
              <ReservationTable title="Arrivals today" rows={board.data.arrivals} emptyText="No arrivals expected today." balances={board.data.balances} testId="fd-arrivals" {...common} />
              <ReservationTable title="Departures today" rows={board.data.departures} emptyText="No departures today." balances={board.data.balances} showBalance testId="fd-departures" {...common} />
              <ReservationTable title="In house" rows={board.data.inHouse} emptyText="Nobody is in house." balances={board.data.balances} showBalance testId="fd-inhouse" {...common} />
            </div>
          )}
        </AsyncView>
      )}
    </>
  );
}
