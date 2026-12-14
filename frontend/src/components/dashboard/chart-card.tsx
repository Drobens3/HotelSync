"use client";

import { Table2, LineChart as LineIcon } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export interface TableView {
  columns: string[];
  rows: (string | number)[][];
}

/** Card wrapper for charts with an accessible table view toggle. */
export function ChartCard({
  title,
  description,
  table,
  children,
  legend,
}: {
  title: string;
  description?: string;
  table?: TableView;
  legend?: { label: string; color: string }[];
  children: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-0.5">{description}</CardDescription>}
        </div>
        {table && (
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            aria-label={asTable ? `Show ${title} as chart` : `Show ${title} as table`}
            aria-pressed={asTable}
          >
            {asTable ? <LineIcon className="size-4" /> : <Table2 className="size-4" />}
          </button>
        )}
      </CardHeader>
      <CardContent>
        {legend && !asTable && (
          <div className="mb-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
            {legend.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
        {asTable && table ? (
          <div className="max-h-64 overflow-y-auto rounded-md border">
            <Table>
              <THead>
                <TR>
                  {table.columns.map((c) => (
                    <TH key={c}>{c}</TH>
                  ))}
                </TR>
              </THead>
              <TBody>
                {table.rows.map((r, i) => (
                  <TR key={i}>
                    {r.map((v, j) => (
                      <TD key={j} className="tabular py-1.5 text-xs">
                        {v}
                      </TD>
                    ))}
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
