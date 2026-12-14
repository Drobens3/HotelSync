import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, LinkButton, Loading, PageHeader } from "../components/ui";
import WeatherCard from "../components/WeatherCard";
import { canOperateFrontDesk, canReadGuestData } from "../lib/roles";
import { useAuth } from "../lib/auth";
import { fetchDashboard } from "../lib/data";
import { formatDateOnly, isValidDateString, todayInTimeZone } from "../lib/dates";
import { formatInt, formatMoney, formatPercent, roomStatusLabel } from "../lib/format";
import { friendlyError } from "../lib/validation";
import { ROOM_STATUSES, type Dashboard } from "../lib/types";

function Kpi({ id, label, value, detail }: { id: string; label: string; value: string; detail?: string }) {
  return (
    <div data-testid={id} className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight" data-testid={`${id}-value`}>
        {value}
      </p>
      {detail && <p className="mt-1 text-sm text-muted">{detail}</p>}
    </div>
  );
}

/** Pure presentation of a get_dashboard payload (all money arrives as integer minor units). */
export function DashboardView({ data }: { data: Dashboard }) {
  const cur = data.property.currency;
  const total = data.rooms.total;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi id="kpi-occupancy" label="Occupancy" value={formatPercent(data.occupancy.percent)} detail={`${formatInt(data.occupancy.occupied)} of ${formatInt(data.occupancy.sellable)} sellable rooms`} />
        <Kpi id="kpi-in-house" label="In house" value={formatInt(data.in_house)} detail="Guests checked in tonight" />
        <Kpi id="kpi-arrivals" label="Arrivals" value={`${formatInt(data.arrivals.checked_in)} / ${formatInt(data.arrivals.expected)}`} detail={`${formatInt(data.arrivals.checked_in)} checked in of ${formatInt(data.arrivals.expected)} expected`} />
        <Kpi id="kpi-departures" label="Departures" value={`${formatInt(data.departures.checked_out)} / ${formatInt(data.departures.expected)}`} detail={`${formatInt(data.departures.checked_out)} checked out of ${formatInt(data.departures.expected)} expected`} />
        <Kpi id="kpi-adr" label="ADR (average daily rate)" value={formatMoney(data.revenue.adr_minor, cur)} />
        <Kpi id="kpi-revpar" label="RevPAR" value={formatMoney(data.revenue.revpar_minor, cur)} />
        <Kpi id="kpi-revenue" label="Room revenue today" value={formatMoney(data.revenue.room_revenue_today_minor, cur)} />
      </div>
      <Card>
        <h2 className="text-lg font-semibold">Room status</h2>
        <p className="text-sm text-muted">{formatInt(total)} rooms in total</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="room-status-breakdown">
          {ROOM_STATUSES.map((s) => {
            const n = data.rooms.by_status[s];
            const pct = total > 0 ? Math.round((n / total) * 100) : 0;
            return (
              <li key={s} className="space-y-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span>{roomStatusLabel(s)}</span>
                  <span className="font-semibold">{formatInt(n)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                  <div className="h-full rounded-full bg-accent-fill" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

export default function DashboardPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const tz = selectedProperty?.timezone ?? "UTC";
  const [date, setDate] = useState(() => todayInTimeZone(tz));
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: Dashboard }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const propertyId = selectedProperty?.id;

  // Reset to "today" in the property's timezone when the property changes.
  useEffect(() => {
    setDate(todayInTimeZone(tz));
  }, [propertyId, tz]);

  useEffect(() => {
    if (!propertyId || !isValidDateString(date)) return;
    let cancelled = false;
    setState({ status: "loading" });
    fetchDashboard(propertyId, date)
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((e) => !cancelled && setState({ status: "error", message: friendlyError(e, "We could not load the dashboard.") }));
    return () => {
      cancelled = true;
    };
  }, [propertyId, date, attempt]);

  if (!selectedProperty) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Card>
          <p>This organization has no properties yet.</p>
          <p className="mt-1 text-muted">Create a new organization with demo data from onboarding, or ask an owner to add a property.</p>
          <Link to="/onboarding" className="mt-3 inline-flex min-h-11 items-center">
            Set up a hotel
          </Link>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${selectedProperty.name} · ${isValidDateString(date) ? formatDateOnly(date) : "choose a date"} (${tz})`}>
        <label className="text-sm font-medium">
          <span className="block">Business date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 min-h-11 rounded-xl border border-control bg-surface px-3 text-base"
          />
        </label>
      </PageHeader>
      <nav aria-label="Quick links" className="mb-6 flex flex-wrap gap-3">
        {canReadGuestData(role) && <LinkButton to="/front-desk">Front desk</LinkButton>}
        {canOperateFrontDesk(role) && (
          <LinkButton to="/reservations/new" variant="secondary">
            New reservation
          </LinkButton>
        )}
        <LinkButton to="/housekeeping" variant="secondary">
          Housekeeping
        </LinkButton>
      </nav>
      <div className="mb-6">
        <WeatherCard propertyId={selectedProperty.id} />
      </div>
      {!isValidDateString(date) ? (
        <Alert tone="warn">Choose a valid business date.</Alert>
      ) : state.status === "loading" ? (
        <Loading label="Loading dashboard…" />
      ) : state.status === "error" ? (
        <div className="space-y-3">
          <Alert>{state.message}</Alert>
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </Button>
        </div>
      ) : state.data.rooms.total === 0 ? (
        <Card>
          <p>This property has no rooms yet.</p>
          <p className="mt-1 text-muted">Load the demo data from a new organization in onboarding to see the dashboard filled in.</p>
        </Card>
      ) : (
        <DashboardView data={state.data} />
      )}
    </>
  );
}
