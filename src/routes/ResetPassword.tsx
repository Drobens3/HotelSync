import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert, Button, TextField } from "../components/ui";
import { supabase } from "../lib/supabase";
import { callbackUrl, rememberRecoveryIntent } from "../lib/authFlow";
import { friendlyError, validateEmail } from "../lib/validation";

export default function ResetPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = validateEmail(email);
    setFieldError(v ?? undefined);
    setError(null);
    if (v) return;
    setBusy(true);
    // PKCE: the email link returns to /auth/callback?code=... (exact allow-listed URL). The intent
    // flag makes the callback forward the now-signed-in user to /update-password.
    rememberRecoveryIntent();
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: callbackUrl() });
    setBusy(false);
    if (err) setError(friendlyError(err));
    else setSent(true);
  }

  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a link to choose a new one." footer={<Link to="/login">Back to sign in</Link>}>
      {sent ? (
        <Alert tone="success">
          <span data-testid="reset-sent">If an account exists for {email.trim()}, a reset link is on its way.</span>
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError} />
          <Button type="submit" className="w-full" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
