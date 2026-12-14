import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Loading, PageHeader, SelectField, TextField } from "../components/ui";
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
  const { selectedProperty } = useAuth();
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
      <PageHeader title="Rooms" subtitle={`${selectedProperty.name} · read-only`} />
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
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} data-testid="room-row" className="border-b border-line last:border-0">
                      <th scope="row" className="px-4 py-3 font-semibold">{r.number}</th>
                      <td className="px-4 py-3">{r.floor ?? "—"}</td>
                      <td className="px-4 py-3">{r.type_name ?? "—"}</td>
                      <td className="px-4 py-3" data-testid="room-status">{roomStatusLabel(r.status)}</td>
                    </tr>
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
