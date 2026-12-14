import { Fragment, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Loading, PageHeader, SelectField, TextField } from "../components/ui";
import { RoomStatusControl } from "../components/RoomStatusControl";
import { allowedRoomTransitions } from "../lib/roles";
import { useAuth } from "../lib/auth";
import { fetchRooms } from "../lib/data";
import { roomStatusLabel } from "../lib/format";
import { friendlyError } from "../lib/validation";
import { ROOM_STATUSES, type RoomRow } from "../lib/types";

export function filterRooms(rooms: RoomRow[], status: string, query: string): RoomRow[] {
  const q = query.trim().toLowerCase();
  return rooms.filter(
    (r) =>
      (status === "all" || r.status === status) &&
      (!q || r.number.toLowerCase().includes(q) || (r.type_name ?? "").toLowerCase().includes(q) || (r.type_code ?? "").toLowerCase().includes(q)),
  );
}

export default function RoomsPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const propertyId = selectedProperty?.id;
  const [rooms, setRooms] = useState<RoomRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!propertyId) return;
    let cancelled = false;
    setRooms(null);
    setError(null);
    fetchRooms(propertyId)
      .then((r) => !cancelled && setRooms(r))
      .catch((e) => !cancelled && setError(friendlyError(e, "We could not load the rooms.")));
    return () => {
      cancelled = true;
    };
  }, [propertyId, attempt]);

  const canChange = role === "owner" || role === "manager" || role === "front_desk" || role === "housekeeping";
  const shown = useMemo(() => (rooms ? filterRooms(rooms, status, query) : []), [rooms, status, query]);

  if (!selectedProperty) {
    return (
      <>
        <PageHeader title="Rooms" />
        <Card>This organization has no properties yet.</Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Rooms" subtitle={selectedProperty.name} />
      {notice && (
        <div className="mb-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}
      {error ? (
        <div className="space-y-3">
          <Alert>{error}</Alert>
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </Button>
        </div>
      ) : !rooms ? (
        <Loading label="Loading rooms…" />
      ) : rooms.length === 0 ? (
        <Card>
          <p>This property has no rooms yet.</p>
        </Card>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <TextField label="Search rooms" type="search" placeholder="Room number or type" value={query} onChange={(e) => setQuery(e.target.value)} />
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              {ROOM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {roomStatusLabel(s)}
                </option>
              ))}
            </SelectField>
          </div>
          <p className="mb-2 text-sm text-muted" role="status" data-testid="room-count">
            Showing {shown.length} of {rooms.length} rooms
          </p>
          {shown.length === 0 ? (
            <Card>No rooms match your filters.</Card>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <caption className="sr-only">Rooms of {selectedProperty.name}</caption>
                <thead className="border-b border-line bg-surface-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Floor</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Type</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    {canChange && <th scope="col" className="px-4 py-3 font-semibold">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <Fragment key={r.id}>
                      <tr data-testid="room-row" className="border-b border-line last:border-0">
                        <th scope="row" className="px-4 py-3 font-semibold">{r.number}</th>
                        <td className="px-4 py-3">{r.floor ?? "—"}</td>
                        <td className="px-4 py-3">{r.type_name ?? "—"}</td>
                        <td className="px-4 py-3" data-testid="room-status">{roomStatusLabel(r.status)}</td>
                        {canChange && (
                          <td className="px-4 py-3">
                            {allowedRoomTransitions(role, r.status).length > 0 ? (
                              <Button variant="secondary" aria-expanded={editing === r.id} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                                Change status<span className="sr-only"> of room {r.number}</span>
                              </Button>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                      {canChange && editing === r.id && (
                        <tr className="border-b border-line bg-surface-2">
                          <td colSpan={5} className="px-4 py-3">
                            <RoomStatusControl
                              room={r}
                              role={role}
                              onClose={() => setEditing(null)}
                              onChanged={(m) => {
                                setNotice(m);
                                setEditing(null);
                                setAttempt((a) => a + 1);
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
