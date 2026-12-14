import { useRef, useState } from "react";
import { Alert, Button, Card, SelectField, TextField } from "./ui";
import { AsyncView } from "./StateViews";
import { formatMoney } from "../lib/format";
import { CARD_ERROR, CARD_HINT, containsCardNumber, currencyDigits, minorToInputString, parseAmountToMinor } from "../lib/money";
import { friendlyOpError } from "../lib/opErrors";
import { getFolio, postCharge, recordPayment } from "../lib/ops";
import { canPostFolio } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import type { FolioData, FolioEntry, MemberRole } from "../lib/types";

const CATEGORIES = [
  ["room", "Room"], ["food_beverage", "Food and beverage"], ["minibar", "Minibar"], ["parking", "Parking"],
  ["spa", "Spa"], ["fee", "Fee"], ["tax", "Tax"], ["other", "Other"],
] as const;
const METHODS = [
  ["cash", "Cash"], ["card_external", "Card (external terminal)"], ["bank_transfer", "Bank transfer"], ["other", "Other"],
] as const;
const TYPE_LABEL: Record<string, string> = { charge: "Charge", payment: "Payment", adjustment: "Adjustment", refund: "Refund" };

/** Running balance after each entry: display-only cumulative sum of the server's signed integer amounts. */
export function withRunningBalance(entries: FolioEntry[]): Array<FolioEntry & { running: number }> {
  let sum = 0;
  return entries.map((e) => {
    sum += e.amount_minor;
    return { ...e, running: sum };
  });
}

/** Pure presentation of a get_folio payload. */
export function FolioTable({ data, entryDate }: { data: FolioData; entryDate?: (iso: string) => string }) {
  const cur = data.folio.currency;
  const rows = withRunningBalance(data.entries);
  const fmtDate = entryDate ?? ((iso: string) => iso.slice(0, 10));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">Folio is {data.folio.status}. Positive balance means the guest owes the hotel.</p>
        <p className="text-lg font-bold" data-testid="folio-balance">
          Balance due: <span data-testid="folio-balance-value">{formatMoney(data.balance_minor, cur)}</span>
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted">No entries yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[36rem] text-left text-sm" data-testid="folio-table">
            <caption className="sr-only">Folio entries with running balance</caption>
            <thead className="border-b border-line bg-surface-2">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                <th scope="col" className="px-3 py-2 font-semibold">Description</th>
                <th scope="col" className="px-3 py-2 font-semibold">Category</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Amount</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0" data-testid="folio-row">
                  <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.created_at)}</td>
                  <td className="px-3 py-2">
                    {e.description ?? TYPE_LABEL[e.entry_type] ?? e.entry_type}
                    {e.entry_type === "payment" && e.method ? <span className="text-muted"> ({e.method.replace(/_/g, " ")})</span> : null}
                  </td>
                  <td className="px-3 py-2">{e.entry_type === "charge" ? (e.category ?? "other").replace(/_/g, " ") : (TYPE_LABEL[e.entry_type] ?? e.entry_type)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(e.amount_minor, cur)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(e.running, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** One idempotency key per distinct posting attempt: reused on retry, renewed when the inputs change. */
function useIdempotency() {
  const ref = useRef<{ sig: string; key: string } | null>(null);
  return {
    keyFor(sig: string): string {
      if (!ref.current || ref.current.sig !== sig) ref.current = { sig, key: crypto.randomUUID() };
      return ref.current.key;
    },
    reset() {
      ref.current = null;
    },
  };
}

function ChargeForm({ folio, digits, onPosted }: { folio: FolioData; digits: number; onPosted: (m: string) => void }) {
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("other");
  const [errors, setErrors] = useState<{ amount?: string; description?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idem = useIdempotency();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = parseAmountToMinor(amount, digits);
    const errs: typeof errors = {};
    if (!p.ok) errs.amount = p.error;
    const d = description.trim();
    if (d.length < 1 || d.length > 200) errs.description = "Enter a description of 1 to 200 characters.";
    else if (containsCardNumber(d)) errs.description = CARD_ERROR;
    setErrors(errs);
    if (!p.ok || Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await postCharge({ folioId: folio.folio.id, amountMinor: p.minor, description: d, category, key: idem.keyFor(`${p.minor}|${d}|${category}`) });
      idem.reset();
      setAmount("");
      setDescription("");
      onPosted(`Charge of ${formatMoney(p.minor, folio.folio.currency)} posted.`);
    } catch (err) {
      setError(friendlyOpError(err, "The charge could not be posted."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3 rounded-xl border border-line p-4" aria-labelledby="post-charge-h">
      <h3 id="post-charge-h" className="font-semibold">Post charge</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Charge amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} hint={`In ${folio.folio.currency}, for example 25.00`} />
        <SelectField label="Charge category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </SelectField>
      </div>
      <TextField label="Charge description" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={busy}>Post charge</Button>
    </form>
  );
}

function PaymentForm({ folio, digits, onPosted }: { folio: FolioData; digits: number; onPosted: (m: string) => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reference?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idem = useIdempotency();
  const balance = folio.balance_minor;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = parseAmountToMinor(amount, digits);
    const errs: typeof errors = {};
    if (!p.ok) errs.amount = p.error;
    else if (p.minor > balance) errs.amount = `The payment cannot be more than the balance due (${formatMoney(balance, folio.folio.currency)}).`;
    const ref = reference.trim();
    if (ref.length > 100) errs.reference = "The reference is too long.";
    else if (containsCardNumber(ref)) errs.reference = CARD_ERROR;
    setErrors(errs);
    if (!p.ok || Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await recordPayment({ folioId: folio.folio.id, amountMinor: p.minor, method, reference: ref, key: idem.keyFor(`${p.minor}|${method}|${ref}`) });
      idem.reset();
      setAmount("");
      setReference("");
      onPosted(`Payment of ${formatMoney(p.minor, folio.folio.currency)} recorded.`);
    } catch (err) {
      setError(friendlyOpError(err, "The payment could not be recorded."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3 rounded-xl border border-line p-4" aria-labelledby="record-payment-h">
      <h3 id="record-payment-h" className="font-semibold">Record payment</h3>
      {balance <= 0 ? (
        <p className="text-sm text-muted">Nothing is due on this folio.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <TextField label="Payment amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} hint={`Balance due ${formatMoney(balance, folio.folio.currency)}`} />
              <Button type="button" variant="ghost" onClick={() => setAmount(minorToInputString(balance, digits))}>
                Use full balance
              </Button>
            </div>
            <SelectField label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </SelectField>
          </div>
          <TextField label="Reference (optional)" autoComplete="off" value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} error={errors.reference} hint={CARD_HINT} />
          {error && <Alert>{error}</Alert>}
          <Button type="submit" loading={busy}>Record payment</Button>
        </>
      )}
    </form>
  );
}

/** Folio of one reservation: entries, balance and (for allowed roles) posting forms. Balance is computed by the database. */
export default function Folio({ reservationId, role, onChanged }: { reservationId: string; role: MemberRole | null | undefined; onChanged?: () => void }) {
  const f = useAsync(() => getFolio(reservationId), [reservationId], { errorText: "We could not load the folio." });
  const [notice, setNotice] = useState<string | null>(null);
  const data = f.data;
  const digits = currencyDigits(data?.folio.currency ?? "USD");
  const done = (m: string) => {
    setNotice(m);
    f.reload();
    onChanged?.();
  };
  return (
    <Card className="space-y-4">
      <h2 id="folio-h" className="text-lg font-semibold">Folio</h2>
      <AsyncView loading={f.loading && !data} error={f.error} onRetry={f.reload} label="Loading folio…">
        {!data ? (
          <p className="text-muted">The folio opens at check-in. There is nothing to bill yet.</p>
        ) : (
          <>
            {notice && <Alert tone="success">{notice}</Alert>}
            <FolioTable data={data} entryDate={(iso) => new Date(iso).toLocaleDateString("en-CA")} />
            {canPostFolio(role) && (
              <div className="grid gap-4 lg:grid-cols-2">
                {data.folio.status === "open" ? <ChargeForm folio={data} digits={digits} onPosted={done} /> : <p className="text-sm text-muted">The folio is closed, so new charges cannot be posted.</p>}
                <PaymentForm folio={data} digits={digits} onPosted={done} />
              </div>
            )}
          </>
        )}
      </AsyncView>
    </Card>
  );
}
