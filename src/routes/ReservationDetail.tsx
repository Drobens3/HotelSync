import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Alert, Card, PageHeader } from "../components/ui";
import { AsyncView, StatusBadge, guestName } from "../components/StateViews";
import { ReservationActions } from "../components/ReservationActions";
import Folio from "../components/Folio";
import { useAuth } from "../lib/auth";
import { formatDateOnly, todayInTimeZone } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { getHistory, getReservation } from "../lib/ops";
import { canReadGuestData } from "../lib/roles";
import { useAsync } from "../lib/useAsync";

const ACTION_LABEL: Record<string, string> = {
  created: "Reservation created", room_assigned: "Room assigned", checked_in: "Checked in",
  checked_out: "Checked out", cancelled: "Cancelled", no_show: "Marked no-show",
};

export default function ReservationDetailPage() {
  const { id = "" } = useParams();
  const { selectedProperty, selectedOrg } = useAuth();
  const location = useLocation();
  const role = selectedOrg?.role;
  const [notice, setNotice] = useState<string | null>((location.state as { created?: boolean } | null)?.created ? "Reservation created and confirmed." : null);
  const res = useAsync(() => getReservation(id), [id], { enabled: canReadGuestData(role), errorText: "We could not load this reservation." });
  const hist = useAsync(() => getHistory(id), [id], { enabled: canReadGuestData(role), errorText: "We could not load the history." });
  const [folioKey, setFolioKey] = useState(0);

  if (!canReadGuestData(role)) {
    return (
      <>
        <PageHeader title="Reservation" />
        <Alert tone="info">Your role cannot view reservations.</Alert>
      </>
    );
  }
  const r = res.data;
  const businessDate = todayInTimeZone(selectedProperty?.timezone ?? "UTC");
  const reloadAll = (m: string) => {
    setNotice(m);
    res.reload();
    hist.reload();
    setFolioKey((k) => k + 1);
  };

  return (
    <>
      <PageHeader title={r ? `Reservation ${r.confirmation_code}` : "Reservation"} subtitle={r ? guestName(r.guest) : undefined}>
        <Link to="/reservations" className="inline-flex min-h-11 items-center">Back to reservations</Link>
      </PageHeader>
      <AsyncView loading={res.loading && !r} error={res.error} onRetry={res.reload} label="Loading reservation…">
        {!r ? (
          <Alert tone="warn">This reservation was not found.</Alert>
        ) : (
          <div className="space-y-6">
            {notice && <Alert tone="success">{notice}</Alert>}
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold">Details</h2>
                <StatusBadge status={r.status} />
              </div>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {([
                  ["Guest", r.guest ? <Link key="g" to={`/guests/${r.guest_id}`}>{guestName(r.guest)}</Link> : "—"],
                  ["Confirmation", r.confirmation_code],
                  ["Arrival", formatDateOnly(r.check_in)],
                  ["Departure", formatDateOnly(r.check_out)],
                  ["Room type", `${r.type_name ?? "—"}${r.type_code ? ` (${r.type_code})` : ""}`],
                  ["Room", r.room_number ?? "Not assigned"],
                  ["Guests", `${r.adults} adult${r.adults === 1 ? "" : "s"}${r.children ? `, ${r.children} child${r.children === 1 ? "" : "ren"}` : ""}`],
                  ["Total", formatMoney(r.total_minor, r.currency)],
                  ["Source", r.source.replace(/_/g, " ")],
                  ["Email", r.guest?.email ?? "—"],
                  ["Phone", r.guest?.phone ?? "—"],
                ] as [string, React.ReactNode][]).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-medium" data-testid={`res-${k.toLowerCase().replace(/ /g, "-")}`}>{v}</dd>
                  </div>
                ))}
              </dl>
              {selectedProperty && <ReservationActions reservation={r} role={role} propertyId={selectedProperty.id} businessDate={businessDate} onDone={reloadAll} />}
            </Card>

            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Status timeline</h2>
              <AsyncView loading={hist.loading && !hist.data} error={hist.error} onRetry={hist.reload} label="Loading history…">
                {(hist.data ?? []).length === 0 ? (
                  <p className="text-muted">No history yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[28rem] text-left text-sm" data-testid="history-table">
                      <caption className="sr-only">Reservation history</caption>
                      <thead className="border-b border-line bg-surface-2">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">When</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Event</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Status change</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(hist.data ?? []).map((h) => (
                          <tr key={h.id} className="border-b border-line last:border-0" data-testid="history-row">
                            <td className="whitespace-nowrap px-3 py-2">{new Date(h.created_at).toLocaleString()}</td>
                            <td className="px-3 py-2">{ACTION_LABEL[h.action] ?? h.action}</td>
                            <td className="px-3 py-2">{h.to_status ? `${h.from_status ? h.from_status.replace(/_/g, " ") + " → " : ""}${h.to_status.replace(/_/g, " ")}` : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AsyncView>
            </Card>

            <Folio key={folioKey} reservationId={r.id} role={role} onChanged={() => undefined} />
          </div>
        )}
      </AsyncView>
    </>
  );
}
