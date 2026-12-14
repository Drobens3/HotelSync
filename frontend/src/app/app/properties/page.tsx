"use client";

import { Building2, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { api, fetcher } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Property } from "@/lib/types";
import { formatDate, titleCase } from "@/lib/utils";

const TYPES = ["hotel", "resort", "boutique", "motel", "serviced_apartment", "other"];
const FIELDS: { key: keyof Property; label: string; placeholder?: string; span?: boolean }[] = [
  { key: "name", label: "Property name", span: true },
  { key: "code", label: "Code", placeholder: "e.g. NYC1" },
  { key: "timezone", label: "Timezone", placeholder: "America/New_York" },
  { key: "currency", label: "Currency", placeholder: "USD" },
  { key: "country", label: "Country (ISO-2)", placeholder: "US" },
  { key: "city", label: "City" },
  { key: "address_line1", label: "Address", span: true },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "check_in_time", label: "Check-in time", placeholder: "15:00" },
  { key: "check_out_time", label: "Check-out time", placeholder: "11:00" },
];

type FormState = Record<string, string>;

function toForm(p?: Property): FormState {
  const f: FormState = { property_type: p?.property_type ?? "hotel" };
  FIELDS.forEach(({ key }) => (f[key] = p ? String(p[key] ?? "") : ""));
  if (!p) {
    f.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    f.currency = "USD";
    f.check_in_time = "15:00";
    f.check_out_time = "11:00";
  }
  return f;
}

function PropertyDialog({ open, onOpenChange, property, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; property?: Property; onSaved: () => void }) {
  const [form, setForm] = useState<FormState>(toForm(property));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body: Record<string, string | null> = {};
    Object.entries(form).forEach(([k, v]) => (body[k] = v.trim() === "" ? null : v.trim()));
    if (body.currency) body.currency = body.currency.toUpperCase();
    if (body.country) body.country = body.country.toUpperCase();
    try {
      if (property) await api(`/properties/${property.id}`, { method: "PATCH", body });
      else await api("/properties", { method: "POST", body });
      toast.success(property ? "Property updated" : "Property created");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{property ? `Edit ${property.name}` : "Add property"}</DialogTitle>
            <DialogDescription>
              {property ? "Changes are recorded in the audit log." : "New properties get their own settings, business date and AI agent configuration."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="property_type">Type</Label>
              <Select value={form.property_type} onValueChange={(v) => setForm({ ...form, property_type: v })}>
                <SelectTrigger id="property_type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {titleCase(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {FIELDS.map((f) => (
              <div key={f.key} className={f.span ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
                <Label htmlFor={f.key}>{f.label}</Label>
                <Input
                  id={f.key}
                  value={form[f.key]}
                  placeholder={f.placeholder}
                  required={["name", "code"].includes(f.key)}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : property ? "Save changes" : "Create property"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PropertiesPage() {
  const { hasOrgPermission, refreshMe } = useSession();
  const { data, error, mutate } = useSWR<Property[]>("/properties", fetcher as never);
  const [dialog, setDialog] = useState<{ open: boolean; property?: Property }>({ open: false });
  const canManage = hasOrgPermission("properties:manage");
  const saved = () => {
    mutate();
    refreshMe();
  };

  return (
    <div>
      <PageHeader
        title="Properties"
        description="Hotels and resorts in your organization. Each property has isolated rooms, guests, finances and agents."
        actions={
          canManage && (
            <Button onClick={() => setDialog({ open: true })}>
              <Plus /> Add property
            </Button>
          )
        }
      />
      <Card>
        <CardContent className="px-2 pt-2">
          {error ? (
            <ErrorState message={error.message} onRetry={() => mutate()} />
          ) : !data ? (
            <Skeleton className="m-3 h-40" />
          ) : data.length === 0 ? (
            <EmptyState icon={Building2} title="No properties yet" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Property</TH>
                  <TH>Type</TH>
                  <TH>Location</TH>
                  <TH>Rooms</TH>
                  <TH>Timezone · Currency</TH>
                  <TH>Business date</TH>
                  <TH>Status</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {data.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <p className="font-medium">{p.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{p.code}</p>
                    </TD>
                    <TD>{titleCase(p.property_type)}</TD>
                    <TD className="text-muted-foreground">{[p.city, p.country].filter(Boolean).join(", ") || "—"}</TD>
                    <TD className="tabular">{p.room_count}</TD>
                    <TD className="text-xs">
                      {p.timezone} · {p.currency}
                    </TD>
                    <TD className="text-xs">{formatDate(p.business_date, { year: "numeric" })}</TD>
                    <TD>{p.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TD>
                    <TD className="text-right">
                      {canManage && (
                        <Button variant="ghost" size="icon" aria-label={`Edit ${p.name}`} onClick={() => setDialog({ open: true, property: p })}>
                          <Pencil />
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {dialog.open && (
        <PropertyDialog
          key={dialog.property?.id ?? "new"}
          open={dialog.open}
          property={dialog.property}
          onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
          onSaved={saved}
        />
      )}
    </div>
  );
}
