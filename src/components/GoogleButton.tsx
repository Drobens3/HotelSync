import { useState } from "react";
import { supabase } from "../lib/supabase";
import { callbackUrl, rememberReturnTo } from "../lib/authFlow";
import { friendlyError } from "../lib/validation";
import { Alert, Button } from "./ui";

export function GoogleButton({ returnTo }: { returnTo?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    rememberReturnTo(returnTo);
    const { error: err } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl() } });
    if (err) {
      setError(friendlyError(err, "Google sign-in is not available right now."));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" className="w-full" loading={busy} onClick={() => void go()}>
        Continue with Google
      </Button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
