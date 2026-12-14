import { useMemo, useState } from "react";
import { Alert, Button, Card, PageHeader, SelectField } from "../components/ui";
import { AsyncView, Empty, StatusBadge } from "../components/StateViews";
import { RoomStatusControl } from "../components/RoomStatusControl";
import { useAuth } from "../lib/auth";
import { friendlyOpError } from "../lib/opErrors";
import { fetchRooms } from "../lib/data";
import { completeTask, listTasks, startTask } from "../lib/ops";
import { canWorkTasks } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import { ROOM_STATUSES, type RoomRow, type TaskRow } from "../lib/types";
import { roomStatusLabel } from "../lib/format";

const TYPE_LABEL = { clean: "Clean", inspect: "Inspect", turndown: "Turndown" } as const;

function groupByFloor(rooms: RoomRow[]): Array<[number | null, RoomRow[]]> {
  const m = new Map<number | null, RoomRow[]>();
  for (const r of rooms) m.set(r.floor, [...(m.get(r.floor) ?? []), r]);
  return [...m.entries()].sort((a, b) => (a[0] ?? 999) - (b[0] ?? 999));
}

export default function HousekeepingPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const pid = selectedProperty?.id ?? "";
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<RoomRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const rooms = useAsync(() => fetchRooms(pid), [pid], { enabled: Boolean(pid), errorText: "We could not load the rooms." });
  const tasks = useAsync(() => listTasks(pid, false), [pid], { enabled: Boolean(pid), errorText: "We could not load the tasks." });
  const shown = useMemo(() => (rooms.data ?? []).filter((r) => filter === "all" || r.status === filter), [rooms.data, filter]);
  const floors = useMemo(() => groupByFloor(shown), [shown]);

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;

  async function act(t: TaskRow, kind: "start" | "complete") {
    setBusyTask(t.id);
    setTaskError(null);
    try {
      if (kind === "start") await startTask(t.id);
      else await completeTask(t.id);
      setNotice(`Room ${t.room_number ?? ""}: task ${kind === "start" ? "started" : "completed"}.`);
      tasks.reload();
      rooms.reload();
    } catch (e) {
      setTaskError(friendlyOpError(e, "The task could not be updated."));
    } finally {
      setBusyTask(null);
    }
  }
  const changed = (m: string) => {
    setNotice(m);
    setSelected(null);
    rooms.reload();
    tasks.reload();
  };

  return (
    <>
      <PageHeader title="Housekeeping" subtitle={selectedProperty.name} />
      {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}

      <section aria-labelledby="hk-tasks-h" className="mb-8 space-y-2">
        <h2 id="hk-tasks-h" className="text-lg font-semibold">Tasks</h2>
        {taskError && <Alert>{taskError}</Alert>}
        <AsyncView loading={tasks.loading && !tasks.data} error={tasks.error} onRetry={tasks.reload} label="Loading tasks…">
          {(tasks.data ?? []).length === 0 ? (
            <Empty>No open housekeeping tasks.</Empty>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full min-w-[32rem] text-left text-sm" data-testid="hk-tasks">
                <caption className="sr-only">Open housekeeping tasks</caption>
                <thead className="border-b border-line bg-surface-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Task</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(tasks.data ?? []).map((t) => (
                    <tr key={t.id} data-testid="hk-task-row" className="border-b border-line last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-semibold">Room {t.room_number ?? "?"}{t.floor != null && <span className="font-normal text-muted"> · floor {t.floor}</span>}</th>
                      <td className="px-4 py-3">{TYPE_LABEL[t.task_type]}</td>
                      <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                      <td className="px-4 py-3">
                        {canWorkTasks(role) ? (
                          <div className="flex flex-wrap gap-2">
                            {t.status === "open" && <Button variant="secondary" loading={busyTask === t.id} onClick={() => void act(t, "start")}>Start<span className="sr-only"> task for room {t.room_number}</span></Button>}
                            <Button loading={busyTask === t.id} onClick={() => void act(t, "complete")}>Complete<span className="sr-only"> task for room {t.room_number}</span></Button>
                          </div>
                        ) : (
                          <span className="text-muted">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AsyncView>
      </section>

      <section aria-labelledby="hk-board-h" className="space-y-3">
        <h2 id="hk-board-h" className="text-lg font-semibold">Room board</h2>
        <div className="max-w-xs">
          <SelectField label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All statuses</option>
            {ROOM_STATUSES.map((s) => <option key={s} value={s}>{roomStatusLabel(s)}</option>)}
          </SelectField>
        </div>
        <AsyncView loading={rooms.loading && !rooms.data} error={rooms.error} onRetry={rooms.reload} label="Loading rooms…">
          {selected && (
            <Card className="space-y-2">
              <h3 className="font-semibold">Room {selected.number} is {roomStatusLabel(selected.status).toLowerCase()}</h3>
              <RoomStatusControl key={selected.id + selected.status} room={selected} role={role} onChanged={changed} onClose={() => setSelected(null)} />
            </Card>
          )}
          {floors.length === 0 ? (
            <Empty>No rooms match this filter.</Empty>
          ) : (
            floors.map(([floor, list]) => (
              <div key={String(floor)} data-testid="hk-floor" className="space-y-2">
                <h3 className="font-semibold">Floor {floor ?? "—"} <span className="text-muted">({list.length})</span></h3>
                <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr))]">
                  {list.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(r)}
                        aria-pressed={selected?.id === r.id}
                        data-testid="hk-room"
                        className="flex min-h-11 w-full flex-col items-start gap-1 rounded-xl border border-line bg-surface p-2 text-left hover:bg-surface-2"
                      >
                        <span className="font-semibold">Room {r.number}</span>
                        <StatusBadge status={r.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </AsyncView>
      </section>
    </>
  );
}
