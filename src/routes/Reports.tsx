import { useMemo, useState } from "react";
import { Alert, Card, PageHeader, SelectField, TextField } from "../components/ui";
import { AsyncView, Empty } from "../components/StateViews";
import { DataTable, Pill, RoleNote, Th } from "../components/OpsFields";
import { useAuth } from "../lib/auth";
import { formatDateOnly, todayInTimeZone } from "../lib/dates";
import { formatInt, formatMoney, formatPercent } from "../lib/format";
import {
  SOURCE_LABEL, addDays, getAnalyticsReport, getOccupancyForecast, validateRange, type AnalyticsReport, type ForecastRow,
} from "../lib/opsExpansion";
import { canReadAnalytics, canReadForecast } from "../lib/roles";
import { useAsync } from "../lib/useAsync";

/** Thin bar for a 0-100 value. Decorative: the number next to it carries the meaning. */
function Bar({ pct, estimate }: { pct: number; estimate?: boolean }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <span aria-hidden="true" className="mt-1 block h-1.5 w-full rounded-full bg-surface-2">
      <span className={estimate ? "block h-1.5 rounded-full bg-control" : "block h-1.5 rounded-full bg-brand"} style={{ width: `${w}%` }} />
    </span>
  );
}

export function ForecastTable({ rows, currency }: { rows: ForecastRow[]; currency: string }) {
  return (
    <DataTable caption="Occupancy forecast, estimate per stay date" minWidth="56rem" testId="forecast-table">
      <thead className="border-b border-line bg-surface-2">
        <tr>
          <Th>Stay date</Th><Th right>Sellable rooms</Th><Th right>On the books</Th><Th right>Arrivals</Th><Th right>Departures</Th>
          <Th right>Estimated rooms</Th><Th right>Estimated occupancy</Th><Th right>On-the-books revenue</Th><Th right>Projected revenue (estimate)</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.stay_date} data-testid="forecast-row" className="border-b border-line last:border-0">
            <th scope="row" className="px-3 py-3 text-left font-semibold">
              {formatDateOnly(r.stay_date)}
              {r.no_history && <span className="block text-xs font-normal text-muted">No booking history: estimate equals on the books</span>}
            </th>
            <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.sellable_rooms)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.otb_room_nights)}<span className="block text-xs text-muted">{formatPercent(r.otb_occupancy_pct)}</span></td>
            <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.arrivals)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.departures)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.pickup_estimate_room_nights)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatPercent(r.pickup_estimate_occupancy_pct)}<Bar pct={r.pickup_estimate_occupancy_pct} estimate /></td>
            <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.otb_revenue_minor, currency)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.projected_revenue_minor, currency)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

function Stat({ label, value, testId, note }: { label: string; value: string; testId: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4" data-testid={testId}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-xl font-bold tabular-nums">{value}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}

export function AnalyticsView({ data }: { data: AnalyticsReport }) {
  const c = data.currency;
  const t = data.totals;
  return (
    <div className="space-y-6" data-testid="analytics">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat testId="an-occupancy" label="Occupancy" value={formatPercent(t.occupancy_pct)} note={`${formatInt(t.room_nights_sold)} of ${formatInt(t.available_room_nights)} room nights`} />
        <Stat testId="an-revenue" label="Room revenue" value={formatMoney(t.room_revenue_minor, c)} />
        <Stat testId="an-adr" label="ADR" value={formatMoney(t.adr_minor, c)} note="Average daily rate" />
        <Stat testId="an-revpar" label="RevPAR" value={formatMoney(t.revpar_minor, c)} note="Revenue per available room" />
        <Stat testId="an-bookings" label="Bookings (by arrival date)" value={formatInt(t.bookings)} />
        <Stat testId="an-cancellations" label="Cancellations" value={formatInt(t.cancellations)} note={`${formatPercent(t.cancellation_rate_pct)} of bookings`} />
        <Stat testId="an-noshows" label="No-shows" value={formatInt(t.no_shows)} />
        <Stat testId="an-alos" label="Average length of stay" value={`${t.average_length_of_stay.toFixed(2)} nights`} />
      </dl>

      <section aria-labelledby="an-day-h" className="space-y-2">
        <h3 id="an-day-h" className="text-lg font-semibold">By day</h3>
        <div className="max-h-96 overflow-y-auto rounded-2xl" tabIndex={0} role="region" aria-label="Analytics by day (scrollable)">
          <DataTable caption="Analytics by day" minWidth="40rem" testId="an-by-day">
            <thead className="sticky top-0 border-b border-line bg-surface-2"><tr><Th>Date</Th><Th right>Room nights sold</Th><Th right>Occupancy</Th><Th right>Room revenue</Th><Th right>ADR</Th><Th right>RevPAR</Th></tr></thead>
            <tbody>
              {data.by_day.map((d) => (
                <tr key={d.date} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-3 text-left font-semibold">{formatDateOnly(d.date)}</th>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(d.room_nights_sold)} / {formatInt(d.sellable_rooms)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatPercent(d.occupancy_pct)}<Bar pct={d.occupancy_pct} /></td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(d.room_revenue_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(d.adr_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(d.revpar_minor, c)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </section>

      <section aria-labelledby="an-type-h" className="space-y-2">
        <h3 id="an-type-h" className="text-lg font-semibold">By room type</h3>
        {data.by_room_type.length === 0 ? <Empty>No room types.</Empty> : (
          <DataTable caption="Analytics by room type" minWidth="40rem" testId="an-by-type">
            <thead className="border-b border-line bg-surface-2"><tr><Th>Room type</Th><Th right>Rooms</Th><Th right>Room nights sold</Th><Th right>Occupancy</Th><Th right>Room revenue</Th><Th right>ADR</Th><Th right>RevPAR</Th></tr></thead>
            <tbody>
              {data.by_room_type.map((r) => (
                <tr key={r.room_type_id} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-3 text-left font-semibold">{r.name}<span className="block text-xs font-normal text-muted">{r.code}</span></th>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.sellable_rooms)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(r.room_nights_sold)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatPercent(r.occupancy_pct)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.room_revenue_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.adr_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.revpar_minor, c)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </section>

      <section aria-labelledby="an-src-h" className="space-y-2">
        <h3 id="an-src-h" className="text-lg font-semibold">By booking source</h3>
        {data.by_source.length === 0 ? <Empty>No bookings in this range.</Empty> : (
          <DataTable caption="Analytics by booking source" minWidth="36rem" testId="an-by-source">
            <thead className="border-b border-line bg-surface-2"><tr><Th>Source</Th><Th right>Bookings</Th><Th right>Cancellations</Th><Th right>Room nights sold</Th><Th right>Room revenue</Th><Th right>ADR</Th><Th right>Revenue share</Th></tr></thead>
            <tbody>
              {data.by_source.map((s) => (
                <tr key={s.source} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-3 text-left font-semibold">{SOURCE_LABEL[s.source] ?? s.source}</th>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(s.bookings)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(s.cancellations)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(s.room_nights_sold)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(s.room_revenue_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(s.adr_minor, c)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatPercent(s.revenue_share_pct)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </section>
    </div>
  );
}

export default function ReportsPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const pid = selectedProperty?.id ?? "";
  const currency = selectedProperty?.currency ?? "USD";
  const today = useMemo(() => todayInTimeZone(selectedProperty?.timezone ?? "UTC"), [selectedProperty?.timezone]);
  const [fFrom, setFFrom] = useState(today);
  const [days, setDays] = useState("30");
  const [aFrom, setAFrom] = useState(addDays(today, -29));
  const [aTo, setATo] = useState(today);
  const mayForecast = canReadForecast(role);
  const mayAnalytics = canReadAnalytics(role);
  const forecast = useAsync(() => getOccupancyForecast(pid, fFrom, Number(days)), [pid, fFrom, days], { enabled: Boolean(pid) && mayForecast && Boolean(fFrom), errorText: "We could not load the forecast." });
  const rangeError = validateRange(aFrom, aTo);
  const report = useAsync(() => getAnalyticsReport(pid, aFrom, aTo), [pid, aFrom, aTo], { enabled: Boolean(pid) && mayAnalytics && !rangeError, errorText: "We could not load the report." });

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;

  return (
    <>
      <PageHeader title="Reports" subtitle={selectedProperty.name} />

      {mayForecast && (
        <section aria-labelledby="fc-h" className="mb-10 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="fc-h" className="text-xl font-semibold">Occupancy forecast</h2>
            <Pill tone="warn">Estimate</Pill>
          </div>
          <Alert tone="info">
            This is an estimate, not a guarantee. It starts from the reservations already on the books and adds the average late bookings seen on the same weekday in past weeks.
            It is a fixed calculation (no machine learning). Today&apos;s room availability is assumed for every date. Revenue uses the property currency ({currency}).
          </Alert>
          <div className="grid max-w-xl gap-3 sm:grid-cols-2">
            <TextField label="Start date" type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
            <SelectField label="Number of days" value={days} onChange={(e) => setDays(e.target.value)}>
              {[7, 14, 30, 60, 90].map((n) => <option key={n} value={n}>{n} days</option>)}
            </SelectField>
          </div>
          <AsyncView loading={forecast.loading && !forecast.data} error={forecast.error} onRetry={forecast.reload} label="Loading forecast…">
            {(forecast.data ?? []).length === 0 ? <Empty>No forecast data for this range.</Empty> : <ForecastTable rows={forecast.data ?? []} currency={currency} />}
          </AsyncView>
        </section>
      )}

      {mayAnalytics ? (
        <section aria-labelledby="an-h" className="space-y-3">
          <h2 id="an-h" className="text-xl font-semibold">Analytics report</h2>
          <p className="text-sm text-muted">Realised figures from checked-in and checked-out stays. Nights after today show zero; use the forecast for the future.</p>
          <div className="grid max-w-xl gap-3 sm:grid-cols-2">
            <TextField label="From" type="date" value={aFrom} onChange={(e) => setAFrom(e.target.value)} />
            <TextField label="To" type="date" value={aTo} onChange={(e) => setATo(e.target.value)} error={rangeError ?? undefined} />
          </div>
          {!rangeError && (
            <AsyncView loading={report.loading && !report.data} error={report.error} onRetry={report.reload} label="Loading report…">
              {report.data && <AnalyticsView data={report.data} />}
            </AsyncView>
          )}
        </section>
      ) : (
        <RoleNote>The analytics report is available to owners, managers, accountants and viewers.</RoleNote>
      )}
    </>
  );
}
