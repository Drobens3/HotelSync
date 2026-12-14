import { useMemo, useState } from "react";
import { Alert, Button, Card, PageHeader, SelectField, TextField } from "../components/ui";
import { AsyncView, Empty } from "../components/StateViews";
import { DataTable, Pill, RoleNote, TextAreaField, Th, freeTextHint } from "../components/OpsFields";
import { useAuth } from "../lib/auth";
import { friendlyOpError } from "../lib/opErrors";
import { formatDateOnly, todayInTimeZone } from "../lib/dates";
import { formatInt, roleLabel } from "../lib/format";
import {
  DEPARTMENTS, DEPARTMENT_LABEL, LIMITS, addDays, cancelShift, createShift, getStaffingSummary, listMembers, listShifts, memberLabel, shiftMinutes,
  validateRange, validateShiftTimes, type Department, type MemberOption, type StaffingSummary,
} from "../lib/opsExpansion";
import { canManageOperations } from "../lib/roles";
import { useAsync } from "../lib/useAsync";

const hours = (minutes: number): string => `${Math.round(minutes / 6) / 10} h`;

export function CreateShiftForm({ propertyId, members, me, defaultDate, onCreated, onCancel }: {
  propertyId: string; members: MemberOption[]; me: string | null; defaultDate: string; onCreated: (m: string) => void; onCancel: () => void;
}) {
  const [userId, setUserId] = useState("");
  const [department, setDepartment] = useState<Department>("front_desk");
  const [date, setDate] = useState(defaultDate);
  const [start, setStart] = useState("07:00");
  const [end, setEnd] = useState("15:00");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ user?: string; date?: string; times?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const overnight = /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && end <= start && end !== start;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!userId) errs.user = "Choose a staff member.";
    if (!date) errs.date = "Choose a date.";
    const t = validateShiftTimes(start, end);
    if (t) errs.times = t;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await createShift({ propertyId, userId, department, date, start, end, note });
      onCreated("Shift scheduled.");
    } catch (err) {
      setError(friendlyOpError(err, "The shift could not be created."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate aria-label="New shift">
        <h2 className="text-lg font-semibold">New shift</h2>
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Staff member" value={userId} onChange={(e) => setUserId(e.target.value)} error={errors.user}>
            <option value="">Choose…</option>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{memberLabel(m.user_id, members, me, roleLabel)}</option>)}
          </SelectField>
          <SelectField label="Department" value={department} onChange={(e) => setDepartment(e.target.value as Department)}>
            {DEPARTMENTS.map((d) => <option key={d} value={d}>{DEPARTMENT_LABEL[d]}</option>)}
          </SelectField>
          <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} hint="Within 30 days back and one year ahead, in the property time zone." />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Starts" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            <TextField label="Ends" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        {errors.times && <p className="text-sm font-medium text-danger">{errors.times}</p>}
        {overnight && <RoleNote>This shift ends the next day.</RoleNote>}
        <TextAreaField label="Note (optional)" rows={2} value={note} maxLength={LIMITS.shiftNote} onChange={(e) => setNote(e.target.value)} hint={freeTextHint(LIMITS.shiftNote)} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>Schedule shift</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export function StaffingSummaryView({ data }: { data: StaffingSummary }) {
  const h = data.housekeeping;
  return (
    <div className="space-y-4" data-testid="staffing-summary">
      <DataTable caption={`Scheduled staff by department on ${data.date}`} minWidth="24rem">
        <thead className="border-b border-line bg-surface-2"><tr><Th>Department</Th><Th right>Staff</Th><Th right>Shifts</Th><Th right>Scheduled</Th></tr></thead>
        <tbody>
          {DEPARTMENTS.map((d) => (
            <tr key={d} className="border-b border-line last:border-0">
              <th scope="row" className="px-3 py-3 text-left font-semibold">{DEPARTMENT_LABEL[d]}</th>
              <td className="px-3 py-3 text-right tabular-nums">{data.departments[d].staff}</td>
              <td className="px-3 py-3 text-right tabular-nums">{data.departments[d].shifts}</td>
              <td className="px-3 py-3 text-right tabular-nums">{hours(data.departments[d].scheduled_minutes)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t border-line bg-surface-2"><th scope="row" className="px-3 py-3 text-left font-semibold">Total staff</th><td className="px-3 py-3 text-right font-semibold tabular-nums">{data.total_staff}</td><td /><td /></tr></tfoot>
      </DataTable>
      <Card>
        <h3 className="font-semibold">Housekeeping workload</h3>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {[
            ["Housekeepers scheduled", h.scheduled_staff],
            ["Open cleaning tasks", h.open_clean_tasks],
            ["Cleaning in progress", h.in_progress_clean_tasks],
            ["Dirty rooms", h.dirty_rooms],
            ["Departures expected", h.departures_expected],
            ["Departures remaining", h.departures_remaining],
            ["Stay-overs", h.stayovers],
          ].map(([label, v]) => (
            <div key={String(label)} className="flex justify-between gap-3 border-b border-line py-1"><dt className="text-muted">{label}</dt><dd className="font-semibold tabular-nums">{formatInt(Number(v))}</dd></div>
          ))}
          <div className="flex justify-between gap-3 border-b border-line py-1">
            <dt className="text-muted">Tasks per scheduled housekeeper</dt>
            <dd className="font-semibold tabular-nums">{h.tasks_per_scheduled_housekeeper == null ? "No housekeeper scheduled" : h.tasks_per_scheduled_housekeeper}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}

export default function ShiftsPage() {
  const { selectedProperty, selectedOrg, user } = useAuth();
  const role = selectedOrg?.role;
  const pid = selectedProperty?.id ?? "";
  const orgId = selectedOrg?.organization_id ?? "";
  const me = user?.id ?? null;
  const today = useMemo(() => todayInTimeZone(selectedProperty?.timezone ?? "UTC"), [selectedProperty?.timezone]);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 6));
  const [summaryDate, setSummaryDate] = useState(today);
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyCancel, setBusyCancel] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const manage = canManageOperations(role);
  const rangeError = validateRange(from, to);
  const shifts = useAsync(() => listShifts(pid, from, to), [pid, from, to], { enabled: Boolean(pid) && !rangeError, errorText: "We could not load the shifts." });
  const summary = useAsync(() => getStaffingSummary(pid, summaryDate || null), [pid, summaryDate], { enabled: Boolean(pid) && Boolean(summaryDate), errorText: "We could not load the staffing summary." });
  const members = useAsync(() => listMembers(orgId), [orgId], { enabled: Boolean(orgId), errorText: "We could not load the staff list." });
  const memberList = members.data ?? [];

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;

  async function doCancel(id: string) {
    setBusyCancel(id);
    setActionError(null);
    try {
      await cancelShift(id);
      setNotice("Shift cancelled.");
      setConfirming(null);
      shifts.reload();
      summary.reload();
    } catch (e) {
      setActionError(friendlyOpError(e, "The shift could not be cancelled."));
    } finally {
      setBusyCancel(null);
    }
  }

  return (
    <>
      <PageHeader title="Staff shifts" subtitle={selectedProperty.name}>
        {manage && !creating && <Button onClick={() => { setCreating(true); setNotice(null); }}>New shift</Button>}
      </PageHeader>
      {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}
      {creating && (
        <div className="mb-6">
          <AsyncView loading={members.loading && !members.data} error={members.error} onRetry={members.reload} label="Loading staff…">
            <CreateShiftForm
              propertyId={pid}
              members={memberList}
              me={me}
              defaultDate={from}
              onCancel={() => setCreating(false)}
              onCreated={(m) => { setCreating(false); setNotice(m); shifts.reload(); summary.reload(); }}
            />
          </AsyncView>
        </div>
      )}

      <section aria-labelledby="sh-h" className="mb-8 space-y-3">
        <h2 id="sh-h" className="text-lg font-semibold">Schedule</h2>
        <RoleNote>
          {manage ? "You see every shift." : "You see your own shifts only."} Staff appear by role and the last characters of their ID; names are not shown here.
        </RoleNote>
        <div className="grid max-w-xl gap-3 sm:grid-cols-2">
          <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} error={rangeError ?? undefined} />
        </div>
        {actionError && <Alert>{actionError}</Alert>}
        {rangeError ? null : (
          <AsyncView loading={shifts.loading && !shifts.data} error={shifts.error} onRetry={shifts.reload} label="Loading shifts…">
            {(shifts.data ?? []).length === 0 ? (
              <Empty>No shifts in this range.</Empty>
            ) : (
              <DataTable caption="Staff shifts" minWidth="42rem" testId="shift-table">
                <thead className="border-b border-line bg-surface-2"><tr><Th>Date</Th><Th>Time</Th><Th>Staff</Th><Th>Department</Th><Th>Status</Th>{manage && <Th>Actions</Th>}</tr></thead>
                <tbody>
                  {(shifts.data ?? []).map((s) => (
                    <tr key={s.shift_id} data-testid="shift-row" className="border-b border-line last:border-0">
                      <th scope="row" className="px-3 py-3 text-left font-semibold">{formatDateOnly(s.shift_date)}</th>
                      <td className="px-3 py-3 tabular-nums">{s.starts_at}-{s.ends_at}{s.overnight ? " (next day)" : ""}<span className="block text-xs text-muted">{hours(shiftMinutes(s.starts_at, s.ends_at))}</span></td>
                      <td className="px-3 py-3">{memberLabel(s.user_id, memberList, me, roleLabel)}{s.note && <span className="block text-xs text-muted">{s.note}</span>}</td>
                      <td className="px-3 py-3">{DEPARTMENT_LABEL[s.department] ?? s.department}</td>
                      <td className="px-3 py-3"><Pill tone={s.status === "scheduled" ? "info" : "neutral"}>{s.status === "scheduled" ? "Scheduled" : "Cancelled"}</Pill></td>
                      {manage && (
                        <td className="px-3 py-3">
                          {s.status !== "scheduled" ? <span className="text-muted">-</span> : confirming === s.shift_id ? (
                            <div className="flex flex-wrap gap-2">
                              <Button loading={busyCancel === s.shift_id} onClick={() => void doCancel(s.shift_id)}>Confirm cancel<span className="sr-only"> shift on {s.shift_date}</span></Button>
                              <Button variant="secondary" onClick={() => setConfirming(null)}>Keep</Button>
                            </div>
                          ) : (
                            <Button variant="secondary" onClick={() => { setConfirming(s.shift_id); setActionError(null); }}>Cancel shift<span className="sr-only"> on {s.shift_date}</span></Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </AsyncView>
        )}
      </section>

      <section aria-labelledby="ss-h" className="space-y-3">
        <h2 id="ss-h" className="text-lg font-semibold">Staffing summary</h2>
        <div className="max-w-xs"><TextField label="Summary date" type="date" value={summaryDate} onChange={(e) => setSummaryDate(e.target.value)} hint="Counts only, no names." /></div>
        <AsyncView loading={summary.loading && !summary.data} error={summary.error} onRetry={summary.reload} label="Loading summary…">
          {summary.data && <StaffingSummaryView data={summary.data} />}
        </AsyncView>
      </section>
    </>
  );
}
