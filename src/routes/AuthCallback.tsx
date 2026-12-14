import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert, Loading } from "../components/ui";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { takePostAuthPath } from "../lib/authFlow";
import { authCallbackMessage, friendlyError } from "../lib/validation";

// A PKCE code is single-use. Memoize per code so React StrictMode's double effect cannot exchange twice.
const exchanges = new Map<string, Promise<{ error: { message: string } | null }>>();

function readParams(): URLSearchParams {
  const p = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  h.forEach((v, k) => {
    if (!p.has(k)) p.set(k, v);
  });
  return p;
}

export default function AuthCallback() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [exchanged, setExchanged] = useState(false);

  useEffect(() => {
    const params = readParams();
    // Show fixed text only; never render URL content (content-spoofing risk).
    if (params.has("error") || params.has("error_code") || params.has("error_description")) {
      setError(authCallbackMessage(params.get("error_code") ?? params.get("error")));
      return;
    }
    const code = params.get("code");
    if (!code) {
      setExchanged(true); // nothing to exchange; wait for an existing session, else show the error below
      return;
    }
    let p = exchanges.get(code);
    if (!p) {
      p = supabase.auth.exchangeCodeForSession(code);
      exchanges.set(code, p);
    }
    void p.then(({ error: err }) => {
      if (err) setError(friendlyError(err, "This link is invalid or has expired. Please request a new one."));
      else setExchanged(true);
    });
  }, []);

  // Navigate only once the auth context itself has the session (avoids a bounce to /login).
  useEffect(() => {
    if (exchanged && !loading && user) navigate(takePostAuthPath(), { replace: true });
  }, [exchanged, loading, user, navigate]);

  const noSession = exchanged && !loading && !user;
  return (
    <AuthLayout title="Signing you in" footer={error || noSession ? <Link to="/login">Back to sign in</Link> : undefined}>
      {error ? <Alert>{error}</Alert> : noSession ? <Alert>This link is invalid or has expired. Please request a new one.</Alert> : <Loading label="Completing sign-in…" />}
    </AuthLayout>
  );
}
