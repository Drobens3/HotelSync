import { useMemo, useRef, useState } from "react";
import { Alert, Button, Card, PageHeader, SelectField, TextField } from "../components/ui";
import { AsyncView, Empty } from "../components/StateViews";
import { DataTable, Pill, RoleNote, TextAreaField, Th, freeTextHint } from "../components/OpsFields";
import { useAuth } from "../lib/auth";
import { friendlyOpError } from "../lib/opErrors";
import { currencyDigits, parseAmountToMinor } from "../lib/money";
import { formatInt } from "../lib/format";
import {
  INV_REASON_LABEL, LIMITS, SKU_RE, allowedReasons, createInventoryItem, createKeyHolder, listInventory, normalizeSku, parseLevel, parseQuantity,
  reasonIsSigned, recordInventoryMovement, signedDelta, updateInventoryItem, type InvReason, type InventoryRow,
} from "../lib/opsExpansion";
import { canManageOperations, canRecordInventory } from "../lib/roles";
import { useAsync } from "../lib/useAsync";
import type { MemberRole } from "../lib/types";

export function ItemForm({ propertyId, item, onSaved, onCancel }: { propertyId: string; item?: InventoryRow; onSaved: (m: string) => void; onCancel: () => void }) {
  const [sku, setSku] = useState(item?.sku ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "each");
  const [category, setCategory] = useState(item?.category ?? "general");
  const [reorder, setReorder] = useState(String(item?.reorder_level ?? 0));
  const [par, setPar] = useState(String(item?.par_level ?? 0));
  const [active, setActive] = useState(item?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!item && !SKU_RE.test(normalizeSku(sku))) errs.sku = "Use 1 to 40 letters, digits, dots, dashes or underscores.";
    if (!name.trim()) errs.name = "Enter a name.";
    if (!unit.trim()) errs.unit = "Enter a unit, for example each or box.";
    if (!category.trim()) errs.category = "Enter a category.";
    const re = parseLevel(reorder);
    const pr = parseLevel(par);
    if (!re.ok) errs.reorder = re.error;
    if (!pr.ok) errs.par = pr.error;
    if (re.ok && pr.ok && pr.value < re.value) errs.par = "Par level must be at least the reorder level.";
    setErrors(errs);
    if (Object.keys(errs).length || !re.ok || !pr.ok) return;
    setBusy(true);
    setError(null);
    try {
      if (item) {
        await updateInventoryItem({ itemId: item.item_id, name, unit, category, reorder: re.value, par: pr.value, active });
        onSaved(`${name.trim()} updated.`);
      } else {
        await createInventoryItem({ propertyId, sku, name, unit, category, reorder: re.value, par: pr.value });
        onSaved(`${name.trim()} added to the catalogue.`);
      }
    } catch (err) {
      setError(friendlyOpError(err, item ? "The item could not be updated." : "The item could not be created."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate aria-label={item ? `Edit ${item.name}` : "New inventory item"}>
        <h2 className="text-lg font-semibold">{item ? `Edit ${item.name}` : "New inventory item"}</h2>
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          {item ? (
            <div className="space-y-1.5"><span className="block text-sm font-medium">SKU</span><p className="min-h-11 py-2.5 font-mono">{item.sku}</p><p className="text-sm text-muted">The SKU cannot be changed.</p></div>
          ) : (
            <TextField label="SKU" value={sku} maxLength={LIMITS.sku} onChange={(e) => setSku(e.target.value)} error={errors.sku} hint="Stored in upper case. Letters, digits, dot, dash, underscore." required />
          )}
          <TextField label="Name" value={name} maxLength={LIMITS.itemName} onChange={(e) => setName(e.target.value)} error={errors.name} hint={freeTextHint(LIMITS.itemName)} required />
          <TextField label="Unit" value={unit} maxLength={LIMITS.unit} onChange={(e) => setUnit(e.target.value)} error={errors.unit} />
          <TextField label="Category" value={category} maxLength={LIMITS.category} onChange={(e) => setCategory(e.target.value)} error={errors.category} />
          <TextField label="Reorder level" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} error={errors.reorder} hint="Low stock is flagged at or below this quantity." />
          <TextField label="Par level" inputMode="numeric" value={par} onChange={(e) => setPar(e.target.value)} error={errors.par} hint="The target quantity after restocking." />
        </div>
        {item && (
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input type="checkbox" className="size-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active (inactive items cannot receive stock movements)
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>{item ? "Save changes" : "Add item"}</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export function MovementForm({ items, item, role, currency, onRecorded, onCancel }: {
  items: InventoryRow[]; item: InventoryRow; role: MemberRole | null | undefined; currency: string; onRecorded: (m: string) => void; onCancel: () => void;
}) {
  const reasons = allowedReasons(role);
  const [itemId, setItemId] = useState(item.item_id);
  const [reason, setReason] = useState<InvReason>(reasons[0] ?? "usage");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ qty?: string; cost?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keys = useRef(createKeyHolder()).current;
  const current = items.find((i) => i.item_id === itemId) ?? item;
  const digits = currencyDigits(currency);
  const costAllowed = reason === "receipt" && canManageOperations(role);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    const q = parseQuantity(qty);
    if (!q.ok) errs.qty = q.error;
    let cost: number | null = null;
    if (costAllowed && unitCost.trim()) {
      const c = parseAmountToMinor(unitCost, digits);
      if (!c.ok) errs.cost = c.error;
      else cost = c.minor;
    }
    setErrors(errs);
    if (Object.keys(errs).length || !q.ok) return;
    const delta = signedDelta(reason, q.value, direction);
    // One key per distinct submission: a retry of the same inputs reuses it, so the database never posts twice.
    const key = keys.keyFor([itemId, reason, delta, cost, note.trim()].join("|"));
    setBusy(true);
    setError(null);
    try {
      const r = await recordInventoryMovement({ itemId, delta, reason, note, unitCostMinor: cost, key });
      keys.reset();
      onRecorded(
        r.replayed
          ? `This movement was already recorded. ${current.name} on hand: ${formatInt(r.on_hand)}.`
          : `Recorded. ${current.name} on hand: ${formatInt(r.on_hand)} ${current.unit}${r.below_reorder ? " (at or below the reorder level)" : ""}.`,
      );
    } catch (err) {
      setError(friendlyOpError(err, "The movement could not be recorded."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate aria-label="Record stock movement">
        <h2 className="text-lg font-semibold">Record stock movement</h2>
        {role === "housekeeping" && <RoleNote>Housekeeping can record usage (stock taken out) only.</RoleNote>}
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.filter((i) => i.active).map((i) => <option key={i.item_id} value={i.item_id}>{i.sku} · {i.name}</option>)}
          </SelectField>
          <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value as InvReason)}>
            {reasons.map((r) => <option key={r} value={r}>{INV_REASON_LABEL[r]}</option>)}
          </SelectField>
          {reasonIsSigned(reason) && (
            <SelectField label="Direction" value={direction} onChange={(e) => setDirection(e.target.value as "in" | "out")}>
              <option value="in">Add to stock</option>
              <option value="out">Remove from stock</option>
            </SelectField>
          )}
          <TextField label={`Quantity (${current.unit})`} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} error={errors.qty} hint={`On hand now: ${formatInt(current.on_hand)}`} required />
          {costAllowed && <TextField label={`Unit cost in ${currency} (optional)`} inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} error={errors.cost} />}
        </div>
        <TextAreaField label="Note (optional)" rows={2} value={note} maxLength={LIMITS.movementNote} onChange={(e) => setNote(e.target.value)} hint={freeTextHint(LIMITS.movementNote)} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>Record movement</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

type Panel = { kind: "new" } | { kind: "edit"; id: string } | { kind: "move"; id: string } | null;

export default function InventoryPage() {
  const { selectedProperty, selectedOrg } = useAuth();
  const role = selectedOrg?.role;
  const pid = selectedProperty?.id ?? "";
  const currency = selectedProperty?.currency ?? "USD";
  const [panel, setPanel] = useState<Panel>(null);
  const [lowOnly, setLowOnly] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inv = useAsync(() => listInventory(pid), [pid], { enabled: Boolean(pid), errorText: "We could not load the inventory." });
  const all = inv.data ?? [];
  const lowCount = all.filter((i) => i.below_reorder).length;
  const shown = useMemo(() => all.filter((i) => (showInactive || i.active) && (!lowOnly || i.below_reorder)), [all, lowOnly, showInactive]);
  const manage = canManageOperations(role);
  const move = canRecordInventory(role);
  const panelItem = panel && panel.kind !== "new" ? all.find((i) => i.item_id === panel.id) : undefined;

  if (!selectedProperty) return <Card>This organization has no properties yet.</Card>;
  const done = (m: string) => { setNotice(m); setPanel(null); inv.reload(); };
  const open = (p: Panel) => { setPanel(p); setNotice(null); };

  return (
    <>
      <PageHeader title="Inventory" subtitle={selectedProperty.name}>
        {manage && !panel && <Button onClick={() => open({ kind: "new" })}>Add item</Button>}
      </PageHeader>
      {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}
      {!manage && !move && <div className="mb-4"><RoleNote>Your role can view stock levels but not change them.</RoleNote></div>}
      {!manage && move && <div className="mb-4"><RoleNote>Your role can record usage. Only owners and managers can add items or receive stock.</RoleNote></div>}

      {panel?.kind === "new" && <div className="mb-6"><ItemForm propertyId={pid} onSaved={done} onCancel={() => setPanel(null)} /></div>}
      {panel?.kind === "edit" && panelItem && <div className="mb-6"><ItemForm key={panelItem.item_id} propertyId={pid} item={panelItem} onSaved={done} onCancel={() => setPanel(null)} /></div>}
      {panel?.kind === "move" && panelItem && <div className="mb-6"><MovementForm key={panelItem.item_id} items={all} item={panelItem} role={role} currency={currency} onRecorded={done} onCancel={() => setPanel(null)} /></div>}

      <section aria-labelledby="inv-h" className="space-y-3">
        <h2 id="inv-h" className="text-lg font-semibold">Stock on hand</h2>
        <div className="flex flex-wrap gap-x-6">
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><input type="checkbox" className="size-5" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />Low stock only</label>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><input type="checkbox" className="size-5" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Show inactive items</label>
        </div>
        <AsyncView loading={inv.loading && !inv.data} error={inv.error} onRetry={inv.reload} label="Loading inventory…">
          {all.length > 0 && (
            <p className="text-sm" data-testid="low-summary">
              {lowCount === 0 ? "No items are at or below their reorder level." : `${lowCount} ${lowCount === 1 ? "item is" : "items are"} at or below the reorder level.`}
            </p>
          )}
          {shown.length === 0 ? (
            <Empty>{all.length === 0 ? "No inventory items yet." : "No items match these filters."}</Empty>
          ) : (
            <DataTable caption="Inventory stock on hand" minWidth="48rem" testId="inv-table">
              <thead className="border-b border-line bg-surface-2">
                <tr><Th>Item</Th><Th>Category</Th><Th right>On hand</Th><Th right>Reorder at</Th><Th right>To par</Th><Th>Status</Th>{(manage || move) && <Th>Actions</Th>}</tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.item_id} data-testid="inv-row" data-low={i.below_reorder && i.active ? "true" : "false"} className={i.below_reorder && i.active ? "border-b border-line bg-warn-bg text-warn-fg last:border-0" : "border-b border-line last:border-0"}>
                    <th scope="row" className="px-3 py-3 text-left font-semibold">{i.name}<span className="block font-mono text-xs font-normal">{i.sku}</span></th>
                    <td className="px-3 py-3">{i.category}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatInt(i.on_hand)} {i.unit}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatInt(i.reorder_level)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatInt(i.to_par)}</td>
                    <td className="px-3 py-3">{!i.active ? <Pill>Inactive</Pill> : i.below_reorder ? <Pill tone="warn" icon>Low stock</Pill> : <Pill tone="success">OK</Pill>}</td>
                    {(manage || move) && (
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          {move && i.active && <Button variant="secondary" onClick={() => open({ kind: "move", id: i.item_id })}>{role === "housekeeping" ? "Record usage" : "Record movement"}<span className="sr-only"> for {i.name}</span></Button>}
                          {manage && <Button variant="secondary" onClick={() => open({ kind: "edit", id: i.item_id })}>Edit<span className="sr-only"> {i.name}</span></Button>}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </AsyncView>
        <p className="text-sm text-muted">Stock is an append-only ledger: mistakes are corrected with a new movement, never edited.</p>
      </section>
    </>
  );
}
