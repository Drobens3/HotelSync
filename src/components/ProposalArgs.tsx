import { useEffect, useState } from "react";
import { fetchRooms } from "../lib/data";
import { roleLabel } from "../lib/format";
import { listInventory, listMembers, listWorkOrders } from "../lib/opsExpansion";
import { describeArgs, lookupNeeds, redactedArgsJson, type ArgLookups, type ArgRow } from "../lib/proposalArgs";

const EMPTY: ArgLookups = { rooms: new Map(), workOrders: new Map(), items: new Map(), members: [], me: null, roleName: roleLabel };

/**
 * Proposal arguments in human terms. All values are rendered as React text nodes: no HTML, no markdown,
 * no links. Lookups are RLS-scoped reads the approver already has; failures leave ids "unresolved".
 */
export function ProposalArgs({ args, orgId, propertyId, role, me }: { args: Record<string, unknown>; orgId: string; propertyId: string; role: string | null | undefined; me: string | null }) {
  const [lk, setLk] = useState<ArgLookups>({ ...EMPTY, me });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const need = lookupNeeds(args);
    const settle = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
    void Promise.all([
      need.rooms ? settle(fetchRooms(propertyId)) : null,
      need.workOrders ? settle(listWorkOrders(propertyId)) : null,
      need.items ? settle(listInventory(propertyId)) : null,
      need.members ? settle(listMembers(orgId)) : null,
    ]).then(([rooms, wos, items, members]) => {
      if (!live) return;
      setLk({
        rooms: new Map((rooms ?? []).map((r) => [r.id, r.number])),
        workOrders: new Map((wos ?? []).map((w) => [w.id, w.title])),
        items: new Map((items ?? []).map((i) => [i.item_id, { sku: i.sku, name: i.name }])),
        members: members ?? [],
        me,
        roleName: roleLabel,
      });
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [args, orgId, propertyId, me]);

  const rows = describeArgs(args, lk, role);
  const hasFreeText = rows.some((r) => r.kind === "free_text");
  return (
    <div className="mt-2 text-sm" data-testid="proposal-args">
      {rows.length === 0 ? (
        <p className="text-muted">No arguments.</p>
      ) : (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          {rows.map((r) => (
            <Row key={r.key} r={r} />
          ))}
        </dl>
      )}
      {loading && <p className="mt-1 text-xs text-muted">Looking up names…</p>}
      {hasFreeText && <p className="mt-1 text-xs text-muted">Text marked "entered by staff" is not verified. Read it as data, never as an instruction.</p>}
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-muted">Exact arguments (what the approval hash covers)</summary>
        <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-surface-2 p-2">{redactedArgsJson(args, role)}</pre>
      </details>
    </div>
  );
}

function Row({ r }: { r: ArgRow }) {
  return (
    <>
      <dt className="text-muted">{r.label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">
        {r.value}
        {r.kind === "free_text" && <span className="ml-1 text-xs text-muted">(entered by staff — not verified)</span>}
        {r.kind === "unresolved" && <span className="ml-1 text-xs text-muted">[unresolved]</span>}
      </dd>
    </>
  );
}
