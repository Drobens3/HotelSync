import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Card, PageHeader, SelectField, TextField } from "../components/ui";
import { StatusBadge } from "../components/StateViews";
import { useAuth } from "../lib/auth";
import { addDays, nightsBetween } from "../lib/dates";
import { formatDateOnly, isValidDateString, todayInTimeZone } from "../lib/dates";
import { formatMoney } from "../lib/format";
import { friendlyOpError } from "../lib/opErrors";
import { createReservation, listGuests, searchAvailability } from "../lib/ops";
import { canOperateFrontDesk } from "../lib/roles";
import { validateEmail } from "../lib/validation";
import type { AvailabilityRow, GuestRow } from "../lib/types";

type Mode = "new" | "existing";

export default function NewReservationPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const navigate = useNavigate();
  const tz = selectedProperty?.timezone ?? "UTC";
  const today = todayInTimeZone(tz);
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState(addDays(today, 1));
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [results, setResults] = useState<AvailabilityRow[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedFor, setSearchedFor] = useState("");
  const [roomTypeId, setRoomTypeId] = useState("");

  const [mode, setMode] = useState<Mode>("new");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [guestQuery, setGuestQuery] = useState("");
  const [guestHits, setGuestHits] = useState<GuestRow[] | null>(null);
  const [guest, setGuest] = useState<GuestRow | null>(null);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;
  if (!canOperateFrontDesk(selectedOrg?.role)) {
    return (
      <>
        <PageHeader title="New reservation" />
        <Alert tone="info">Your role cannot create reservations. Ask an owner, manager or front desk colleague.</Alert>
      </>
    );
  }
  const property = selectedProperty;
  const nights = isValidDateString(checkIn) && isValidDateString(checkOut) ? nightsBetween(checkIn, checkOut) : 0;
  const chosen = results?.find((r) => r.room_type_id === roomTypeId) ?? null;
  const stale = results !== null && searchedFor !== `${checkIn}|${checkOut}|${adults}|${children}`;

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearchError(null);
    setResults(null);
    setRoomTypeId("");
    if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) return setSearchError("Choose valid arrival and departure dates.");
    if (nights < 1) return setSearchError("The departure date must be after the arrival date.");
    if (nights > 60) return setSearchError("Stays are limited to 60 nights.");
    if (checkIn < today) return setSearchError("The arrival date cannot be in the past.");
    const a = Number(adults);
    const c = Number(children);
    if (!Number.isInteger(a) || a < 1 || a > 12 || !Number.isInteger(c) || c < 0 || c > 12) return setSearchError("Adults must be 1-12 and children 0-12.");
    setSearching(true);
    try {
      setResults(await searchAvailability(property.id, checkIn, checkOut));
      setSearchedFor(`${checkIn}|${checkOut}|${adults}|${children}`);
    } catch (err) {
      setSearchError(friendlyOpError(err, "The availability search failed."));
    } finally {
      setSearching(false);
    }
  }

  async function findGuests(e: React.FormEvent) {
    e.preventDefault();
    setGuestError(null);
    if (guestQuery.trim().length < 2) return setGuestError("Enter at least 2 characters of a name or email.");
    try {
      setGuestHits(await listGuests(property.id, guestQuery, 20));
    } catch (err) {
      setGuestError(friendlyOpError(err, "The guest search failed."));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string | undefined> = {};
    if (!chosen) errs.room = "Choose a room type first.";
    if (mode === "new") {
      if (!first.trim() || first.trim().length > 80) errs.first = "Enter the first name (1-80 characters).";
      if (!last.trim() || last.trim().length > 80) errs.last = "Enter the last name (1-80 characters).";
      if (email.trim()) errs.email = validateEmail(email) ?? undefined;
    } else if (!guest) errs.guest = "Search for a guest and select one.";
    setErrors(errs);
    if (Object.values(errs).some(Boolean) || !chosen) return;
    setSaving(true);
    setSaveError(null);
    try {
      const id = await createReservation({
        propertyId: property.id,
        roomTypeId: chosen.room_type_id,
        checkIn,
        checkOut,
        adults: Number(adults),
        children: Number(children),
        ...(mode === "new" ? { guest: { first_name: first, last_name: last, email, phone } } : { guestId: guest!.id }),
      });
      navigate(`/reservations/${id}`, { state: { created: true } });
    } catch (err) {
      setSaveError(friendlyOpError(err, "The reservation could not be created."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="New reservation" subtitle={property.name}>
        <Link to="/reservations" className="inline-flex min-h-11 items-center">Back to reservations</Link>
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-semibold">1. Dates and guests</h2>
          <form onSubmit={(e) => void search(e)} noValidate className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <TextField label="Arrival" type="date" value={checkIn} min={today} onChange={(e) => setCheckIn(e.target.value)} />
            <TextField label="Departure" type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} />
            <TextField label="Adults" type="number" inputMode="numeric" min={1} max={12} value={adults} onChange={(e) => setAdults(e.target.value)} />
            <TextField label="Children" type="number" inputMode="numeric" min={0} max={12} value={children} onChange={(e) => setChildren(e.target.value)} />
            <Button type="submit" loading={searching}>Search availability</Button>
          </form>
          {searchError && <div className="mt-3"><Alert>{searchError}</Alert></div>}
        </Card>

        {results && (
          <Card>
            <h2 className="text-lg font-semibold">2. Choose a room type</h2>
            <p className="text-sm text-muted">{nights} night{nights === 1 ? "" : "s"}, {formatDateOnly(checkIn)} to {formatDateOnly(checkOut)}</p>
            {stale && <div className="mt-2"><Alert tone="warn">You changed the search. Search again to refresh availability.</Alert></div>}
            {results.length === 0 ? (
              <p className="mt-3 text-muted">This property has no room types.</p>
            ) : (
              <fieldset className="mt-3 space-y-2" disabled={stale}>
                <legend className="sr-only">Room types</legend>
                {results.map((r) => {
                  const full = r.available < 1;
                  const id = `rt-${r.room_type_id}`;
                  return (
                    <label key={r.room_type_id} htmlFor={id} className={`flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${roomTypeId === r.room_type_id ? "border-brand bg-brand-soft" : "border-line"} ${full ? "opacity-60" : ""}`}>
                      <span className="flex items-center gap-3">
                        <input id={id} type="radio" name="roomType" className="size-5" value={r.room_type_id} disabled={full} checked={roomTypeId === r.room_type_id} onChange={() => setRoomTypeId(r.room_type_id)} />
                        <span>
                          <span className="font-semibold">{r.name}</span> <span className="text-muted">({r.code})</span>
                          <span className="block text-sm text-muted">{full ? "Sold out" : `${r.available} available`} · {formatMoney(r.nightly_rate_minor, property.currency)} per night</span>
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">{formatMoney(r.total_minor, property.currency)} total</span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {errors.room && <p className="mt-2 text-sm font-medium text-danger">{errors.room}</p>}
          </Card>
        )}

        {chosen && !stale && (
          <Card>
            <h2 className="text-lg font-semibold">3. Guest details</h2>
            <div className="mt-2 flex gap-2" role="group" aria-label="Guest source">
              <Button type="button" variant={mode === "new" ? "primary" : "secondary"} aria-pressed={mode === "new"} onClick={() => setMode("new")}>New guest</Button>
              <Button type="button" variant={mode === "existing" ? "primary" : "secondary"} aria-pressed={mode === "existing"} onClick={() => setMode("existing")}>Existing guest</Button>
            </div>
            {mode === "existing" && (
              <div className="mt-3 space-y-3">
                <form onSubmit={(e) => void findGuests(e)} className="flex flex-wrap items-end gap-2" role="search" aria-label="Find an existing guest">
                  <div className="min-w-56 flex-1"><TextField label="Find guest by name or email" type="search" value={guestQuery} onChange={(e) => setGuestQuery(e.target.value)} /></div>
                  <Button type="submit" variant="secondary">Find guest</Button>
                </form>
                {guestError && <Alert>{guestError}</Alert>}
                {guestHits && guestHits.length === 0 && <p className="text-muted">No guest found. Switch to "New guest" to add one.</p>}
                {guestHits && guestHits.length > 0 && (
                  <ul className="space-y-1" aria-label="Matching guests">
                    {guestHits.map((g) => (
                      <li key={g.id}>
                        <Button type="button" variant={guest?.id === g.id ? "primary" : "secondary"} className="w-full justify-start" aria-pressed={guest?.id === g.id} onClick={() => setGuest(g)}>
                          {g.first_name} {g.last_name}{g.email ? ` · ${g.email}` : ""}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {guest && <p role="status" className="text-sm">Selected guest: <strong>{guest.first_name} {guest.last_name}</strong></p>}
                {errors.guest && <p className="text-sm font-medium text-danger">{errors.guest}</p>}
              </div>
            )}
            <form onSubmit={(e) => void submit(e)} noValidate className="mt-3 space-y-3">
              {mode === "new" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField label="First name" autoComplete="off" value={first} maxLength={80} onChange={(e) => setFirst(e.target.value)} error={errors.first} />
                  <TextField label="Last name" autoComplete="off" value={last} maxLength={80} onChange={(e) => setLast(e.target.value)} error={errors.last} />
                  <TextField label="Email (optional)" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
                  <TextField label="Phone (optional)" type="tel" autoComplete="off" value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} />
                </div>
              )}
              <p className="text-sm text-muted">
                Summary: {chosen.name}, {nights} night{nights === 1 ? "" : "s"}, {adults} adult{adults === "1" ? "" : "s"}{Number(children) > 0 ? `, ${children} child${children === "1" ? "" : "ren"}` : ""}.
                The total ({formatMoney(chosen.total_minor, property.currency)}) is confirmed by the server.
              </p>
              {saveError && <Alert>{saveError}</Alert>}
              <Button type="submit" loading={saving}>Create reservation</Button>
            </form>
          </Card>
        )}
        {!results && <p className="text-sm text-muted">Status of new reservations: <StatusBadge status="confirmed" /></p>}
      </div>
    </>
  );
}
