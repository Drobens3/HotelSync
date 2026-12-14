import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { GoogleButton } from "../components/GoogleButton";
import { Alert, Button, TextField } from "../components/ui";
import { supabase } from "../lib/supabase";
import { friendlyError, validateEmail, type FieldErrors } from "../lib/validation";

export default function Login() {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: FieldErrors = {};
    const emailErr = validateEmail(email);
    if (emailErr) next.email = emailErr;
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    // On success onAuthStateChange updates the session and <PublicOnly> redirects.
    if (error) setFormError(friendlyError(error));
  }

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back to HotelSync."
      footer={
        <>
          New here? <Link to="/signup">Create an account</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <Button type="submit" className="w-full" loading={busy}>
          Sign in
        </Button>
        <p className="text-sm">
          <Link to="/reset-password" className="inline-flex min-h-11 items-center">
            Forgot your password?
          </Link>
        </p>
      </form>
      <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
      <GoogleButton returnTo={from} />
    </AuthLayout>
  );
}
