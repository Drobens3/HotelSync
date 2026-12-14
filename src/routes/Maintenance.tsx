import { useMemo, useState } from "react";
import { Alert, Button, Card, PageHeader, SelectField, TextField } from "../components/ui";
import { AsyncView, Empty } from "../components/StateViews";
import { DataTable, Pill, RoleNote, TextAreaField, Th, freeTextHint } from "../components/OpsFields";
import { useAuth } from "../lib/auth";
import { fetchRooms } from "../lib/data";
import { friendlyOpError } from "../lib/opErrors";
import { roleLabel } from "../lib/format";
import {
  LIMITS, WO_CATEGORIES, WO_LABEL, WO_PRIORITIES, assignWorkOrder, canChangeWorkOrderStatus, createWorkOrder, isAssignable, isClosedWorkOrder,
  listMembers, listWorkOrders, memberLabel, nextWorkOrderStatuses, updateWorkOrderStatus,
  type MemberOption, type WoCategory, type WoPriority, type WoStatus, type WorkOrderRow,
} from "../lib/opsExpansion";
import { canManageOperations, canReportWorkOrder, canTakeRoomOutOfOrder } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import type { MemberRole, RoomRow } from "../lib/types";

const PRIORITY_TONE = { low: "neutral", normal: "neutral", high: "warn", urgent: "danger" } as const;
const STATUS_TONE = { open: "warn", in_progress: "info", on_hold: "neutral", resolved: "success", cancelled: "neutral" } as const;

export function CreateWorkOrderForm({ propertyId, rooms, role, onCreated, onCancel }: {
  propertyId: string; rooms: RoomRow[]; role: MemberRole | null | undefined; onCreated: (m: string) => void; onCancel: () => void;
}) {
  const [roomId, setRoomId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<WoCategory>("other");
  const [priority, setPriority] = useState<WoPriority>("normal");
  const [outOfOrder, setOutOfOrder] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; room?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mayTakeOut = canTakeRoomOutOfOrder(role);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!title.trim()) errs.title = "Enter a short title.";
    if (outOfOrder && !roomId) errs.room = "Choose the room you want to take out of order.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await createWorkOrder({ propertyId, roomId: roomId || null, title, description, category, priority, takeRoomOutOfOrder: mayTakeOut && outOfOrder });
      onCreated("Work order created.");
    } catch (err) {
      setError(friendlyOpError(err, "The work order could not be created."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" aria-label="New work order" noValidate>
        <h2 className="text-lg font-semibold">New work order</h2>
        {error && <Alert>{error}</Alert>}
        <TextField label="Title" value={title} maxLength={LIMITS.woTitle} onChange={(e) => setTitle(e.target.value)} error={errors.title} hint={freeTextHint(LIMITS.woTitle)} required />
        <TextAreaField label="Description (optional)" value={description} maxLength={LIMITS.woDescription} onChange={(e) => setDescription(e.target.value)} hint={freeTextHint(LIMITS.woDescription)} />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label="Room (optional)" value={roomId} onChange={(e) => setRoomId(e.target.value)} error={errors.room}>
            <option value="">No specific room</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>Room {r.number}</option>)}
          </SelectField>
          <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value as WoCategory)}>
            {WO_CATEGORIES.map((c) => <option key={c} value={c}>{WO_LABEL[c]}</option>)}
          </SelectField>
          <SelectField label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as WoPriority)}>
            {WO_PRIORITIES.map((p) => <option key={p} value={p}>{WO_LABEL[p]}</option>)}
          </SelectField>
        </div>
        <div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="size-5"
              checked={mayTakeOut && outOfOrder}
              disabled={!mayTakeOut}
              aria-describedby="wo-ooo-help"
              onChange={(e) => setOutOfOrder(e.target.checked)}
            />
            Take the room out of order
          </label>
          <p id="wo-ooo-help" className="text-sm text-muted">
            {mayTakeOut
              ? "Requires a room. Occupied rooms cannot be taken out of order. The room is not returned to service automatically when the work order is closed."
              : "Housekeeping cannot take a room out of order. Create the work order and tell the front desk or a manager if the room cannot be used."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>Create work order</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export function ManageWorkOrder({ wo, role, userId, members, onDone, onClose }: {
  wo: WorkOrderRow; role: MemberRole | null | undefined; userId: string | null | undefined; members: MemberOption[];
  onDone: (message: string, hint: string | null) => void; onClose: () => void;
}) {
  const [assignee, setAssignee] = useState(wo.assigned_to ?? "");
  const [target, setTarget] = useState<WoStatus | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"assign" | "status" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mayAssign = canManageOperations(role) && !isClosedWorkOrder(wo.status);
  const mayStatus = canChangeWorkOrderStatus(role, userId, wo);
  const options = nextWorkOrderStatuses(wo.status);

  async function assign() {
    setBusy("assign");
    setError(null);
    try {
      await assignWorkOrder(wo.id, assignee || null);
      onDone(assignee ? "Work order assigned." : "Assignment cleared.", null);
    } catch (e) {
      setError(friendlyOpError(e, "The work order could not be assigned."));
    } finally {
      setBusy(null);
    }
  }
  async function changeStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy("status");
    setError(null);
    try {
      const r = await updateWorkOrderStatus(wo.id, target, note);
      onDone(`Work order is now ${WO_LABEL[r.status]?.toLowerCase() ?? r.status}.`, r.hint);
    } catch (err) {
      setError(friendlyOpError(err, "The status could not be changed."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-4" >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{wo.title}</h2>
          <p className="text-sm text-muted">{wo.room_number ? `Room ${wo.room_number} · ` : ""}{WO_LABEL[wo.category]} · {WO_LABEL[wo.priority]} priority</p>
        </div>
        <Button variant="secondary" onClick={onClose}>Close panel</Button>
      </div>
      {wo.description && <p className="whitespace-pre-wrap text-sm">{wo.description}</p>}
      {wo.resolution_note && <p className="text-sm"><span className="font-semibold">Closing note: </span>{wo.resolution_note}</p>}
      {error && <Alert>{error}</Alert>}

      <section aria-label="Assignment" className="space-y-2">
        <h3 className="font-semibold">Assignment</h3>
        {mayAssign ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48">
              <SelectField label="Assign to" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Unassigned</option>
                {members.filter((m) => isAssignable(m.role)).map((m) => (
                  <option key={m.user_id} value={m.user_id}>{memberLabel(m.user_id, members, userId, roleLabel)}</option>
                ))}
              </SelectField>
            </div>
            <Button variant="secondary" loading={busy === "assign"} disabled={assignee === (wo.assigned_to ?? "")} onClick={() => void assign()}>Save assignment</Button>
          </div>
        ) : (
          <RoleNote>{isClosedWorkOrder(wo.status) ? "Closed work orders cannot be assigned." : "Only owners and managers can assign work orders."} Assigned to: {memberLabel(wo.assigned_to, members, userId, roleLabel)}.</RoleNote>
        )}
      </section>

      <section aria-label="Status" className="space-y-2">
        <h3 className="font-semibold">Status</h3>
        {isClosedWorkOrder(wo.status) ? (
          <RoleNote>This work order is {WO_LABEL[wo.status].toLowerCase()} and cannot change any more.</RoleNote>
        ) : !mayStatus ? (
          <RoleNote>You can change the status only of work orders you reported or that are assigned to you.</RoleNote>
        ) : (
          <form onSubmit={(e) => void changeStatus(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Move to" value={target} onChange={(e) => setTarget(e.target.value as WoStatus)}>
                <option value="">Choose…</option>
                {options.map((s) => <option key={s} value={s}>{WO_LABEL[s]}</option>)}
              </SelectField>
            </div>
            <TextAreaField label="Note (optional)" rows={2} value={note} maxLength={LIMITS.woNote} onChange={(e) => setNote(e.target.value)} hint={freeTextHint(LIMITS.woNote)} />
            <Button type="submit" loading={busy === "status"} disabled={!target}>Update status</Button>
          </form>
        )}
      </section>
    </Card>
  );
}

export default function MaintenancePage() {
  const { selectedProperty, selectedOrg, user } = useAuth();
  const role = selectedOrg?.role;
  const pid = selectedProperty?.id ?? "";
  const orgId = selectedOrg?.organization_id ?? "";
  const userId = user?.id ?? null;
  const [filter, setFilter] = useState<"active" | "closed" | "all">("active");
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const orders = useAsync(() => listWorkOrders(pid), [pid], { enabled: Boolean(pid), errorText: "We could not load the work orders." });
  const members = useAsync(() => listMembers(orgId), [orgId], { enabled: Boolean(orgId), errorText: "We could not load the staff list." });
  const rooms = useAsync(() => fetchRooms(pid), [pid], { enabled: Boolean(pid) && canReportWorkOrder(role), errorText: "We could not load the rooms." });

  const shown = useMemo(
    () => (orders.data ?? []).filter((w) => (filter === "all" ? true : filter === "closed" ? isClosedWorkOrder(w.status) : !isClosedWorkOrder(w.status))),
    [orders.data, filter],
  );
  const selected = (orders.data ?? []).find((w) => w.id === selectedId) ?? null;
  const memberList = members.data ?? [];

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;

  return (
    <>
      <PageHeader title="Maintenance" subtitle={selectedProperty.name}>
        {canReportWorkOrder(role) && !creating && <Button onClick={() => { setCreating(true); setNotice(null); setHint(null); }}>New work order</Button>}
      </PageHeader>
      {notice && <div className="mb-4 space-y-2"><Alert tone="success">{notice}</Alert>{hint && <Alert tone="warn">{hint}</Alert>}</div>}
      {!canReportWorkOrder(role) && <div className="mb-4"><RoleNote>Your role can view work orders but not create or change them.</RoleNote></div>}

      {creating && (
        <div className="mb-6">
          <AsyncView loading={rooms.loading && !rooms.data} error={rooms.error} onRetry={rooms.reload} label="Loading rooms…">
            <CreateWorkOrderForm
              propertyId={pid}
              rooms={rooms.data ?? []}
              role={role}
              onCancel={() => setCreating(false)}
              onCreated={(m) => { setCreating(false); setNotice(m); setHint(null); orders.reload(); rooms.reload(); }}
            />
          </AsyncView>
        </div>
      )}

      {selected && (
        <div className="mb-6">
          <ManageWorkOrder
            key={selected.id + selected.status + (selected.assigned_to ?? "")}
            wo={selected}
            role={role}
            userId={userId}
            members={memberList}
            onClose={() => setSelectedId(null)}
            onDone={(m, h) => { setNotice(m); setHint(h); orders.reload(); rooms.reload(); }}
          />
        </div>
      )}

      <section aria-labelledby="wo-h" className="space-y-3">
        <h2 id="wo-h" className="text-lg font-semibold">Work orders</h2>
        <div className="max-w-xs">
          <SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="active">Active (open, in progress, on hold)</option>
            <option value="closed">Closed (resolved, cancelled)</option>
            <option value="all">All</option>
          </SelectField>
        </div>
        <AsyncView loading={orders.loading && !orders.data} error={orders.error} onRetry={orders.reload} label="Loading work orders…">
          {shown.length === 0 ? (
            <Empty>{filter === "active" ? "No active work orders." : "No work orders match this filter."}</Empty>
          ) : (
            <DataTable caption="Maintenance work orders" minWidth="44rem" testId="wo-table">
              <thead className="border-b border-line bg-surface-2">
                <tr><Th>Work order</Th><Th>Room</Th><Th>Priority</Th><Th>Status</Th><Th>Assigned to</Th><Th>Actions</Th></tr>
              </thead>
              <tbody>
                {shown.map((w) => {
                  const can = canManageOperations(role) ? !isClosedWorkOrder(w.status) : canChangeWorkOrderStatus(role, userId, w);
                  return (
                    <tr key={w.id} data-testid="wo-row" className="border-b border-line last:border-0">
                      <th scope="row" className="px-3 py-3 text-left font-semibold">{w.title}<span className="block text-xs font-normal text-muted">{WO_LABEL[w.category]}</span></th>
                      <td className="px-3 py-3">{w.room_number ?? "-"}</td>
                      <td className="px-3 py-3"><Pill tone={PRIORITY_TONE[w.priority]}>{WO_LABEL[w.priority]}</Pill></td>
                      <td className="px-3 py-3"><Pill tone={STATUS_TONE[w.status]}>{WO_LABEL[w.status]}</Pill></td>
                      <td className="px-3 py-3">{memberLabel(w.assigned_to, memberList, userId, roleLabel)}</td>
                      <td className="px-3 py-3">
                        <Button variant="secondary" onClick={() => { setSelectedId(w.id); setNotice(null); setHint(null); }}>
                          {can ? "Manage" : "Details"}<span className="sr-only"> {w.title}</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          )}
        </AsyncView>
      </section>
    </>
  );
}
