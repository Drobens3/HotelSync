import { useMemo, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert, Button, SelectField, TextField } from "../components/ui";
import { useAuth } from "../lib/auth";
import { createOrganization } from "../lib/data";
import { listTimeZones } from "../lib/dates";
import { friendlyError, validateOnboarding, type FieldErrors } from "../lib/validation";

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "CHF"];

export default function Onboarding() {
  const auth = useAuth();
  const navigate = useNavigate();
  const zones = useMemo(listTimeZones, []);
  const [orgName, setOrgName] = useState("");
  const [propertyName, setPropertyName] = useState("");
  const [timezone, setTimezone] = useState("America/New_York");
  const [currency, setCurrency] = useState("USD");
  const [withDemoData, setWithDemoData] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Members that arrive here by URL go to the dashboard (but not while we are creating, see onSubmit).
  if (auth.memberships.length > 0 && !busy) return <Navigate to="/dashboard" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = validateOnboarding({ orgName, propertyName, timezone, currency });
    setErrors(v);
    setFormError(null);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await createOrganization({ orgName, propertyName, timezone, currency, withDemoData });
      await auth.refresh();
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setFormError(friendlyError(err, "We could not create your hotel. Please try again."));
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Set up your hotel" subtitle="Create your organization and its first property.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}
        <TextField label="Organization name" value={orgName} onChange={(e) => setOrgName(e.target.value)} error={errors.orgName} />
        <TextField label="Property name" value={propertyName} onChange={(e) => setPropertyName(e.target.value)} error={errors.propertyName} />
        <SelectField label="Timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} error={errors.timezone}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </SelectField>
        <SelectField label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} error={errors.currency}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </SelectField>
        <label className="flex min-h-11 items-start gap-3 py-1">
          <input type="checkbox" className="mt-1 size-5 accent-[#0f766e]" checked={withDemoData} onChange={(e) => setWithDemoData(e.target.checked)} />
          <span>Load the fictional HotelSync Grand Hotel demo data (150 rooms)</span>
        </label>
        <Button type="submit" className="w-full" loading={busy}>
          Create hotel
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => void auth.signOut()}>
          Sign out
        </Button>
      </form>
    </AuthLayout>
  );
}
