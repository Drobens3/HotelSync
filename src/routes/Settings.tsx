import { useState, type FormEvent } from "react";
import { Alert, Button, Card, PageHeader, TextField } from "../components/ui";
import { useAuth } from "../lib/auth";
import { updateDisplayName } from "../lib/data";
import { roleLabel } from "../lib/format";
import { friendlyError, validateDisplayName } from "../lib/validation";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function Settings() {
  const { user, profile, memberships, allProperties, selectedProperty, refresh } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    const v = validateDisplayName(name);
    setFieldError(v ?? undefined);
    if (v || !user) return;
    setBusy(true);
    try {
      await updateDisplayName(user.id, name);
      await refresh();
      setSaved(true);
    } catch (err) {
      setError(friendlyError(err, "We could not save your changes."));
    } finally {
      setBusy(false);
    }
  }

  const p = selectedProperty;
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-semibold">Profile</h2>
          <form onSubmit={onSubmit} noValidate className="mt-3 max-w-md space-y-4">
            {error && <Alert>{error}</Alert>}
            {saved && <Alert tone="success">Profile saved.</Alert>}
            <TextField label="Display name" value={name} onChange={(e) => setName(e.target.value)} error={fieldError} />
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </form>
          <dl className="mt-4 divide-y divide-[var(--border)]">
            <Row label="Email">{user?.email ?? "—"}</Row>
            <Row label="Platform role">{roleLabel(profile?.platform_role ?? "user")}</Row>
          </dl>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Organizations</h2>
          <ul className="mt-3 divide-y divide-[var(--border)]" data-testid="memberships">
            {memberships.map((m) => (
              <li key={m.organization_id} className="flex justify-between gap-3 py-2">
                <span>{m.organization_name}</span>
                <span className="text-muted">{roleLabel(m.role)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Property</h2>
          {p ? (
            <dl className="mt-3 divide-y divide-[var(--border)]">
              <Row label="Name">{p.name}</Row>
              <Row label="Timezone">{p.timezone}</Row>
              <Row label="Currency">{p.currency}</Row>
              <Row label="Location">{[p.address, p.city, p.country].filter(Boolean).join(", ") || "—"}</Row>
              <Row label="Rooms">{p.total_rooms ?? "—"}</Row>
              <Row label="Properties in your organizations">{allProperties.length}</Row>
            </dl>
          ) : (
            <p className="mt-3 text-muted">No property selected.</p>
          )}
          <p className="mt-3 text-sm text-muted">Property details are read-only for now.</p>
        </Card>
      </div>
    </>
  );
}
