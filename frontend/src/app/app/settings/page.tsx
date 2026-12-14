"use client";

import { MailCheck, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

function MfaCard() {
  const { me, refreshMe } = useSession();
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4" /> Two-factor authentication
          </CardTitle>
          <CardDescription>Protect your account with a time-based code from an authenticator app.</CardDescription>
        </div>
        {me.mfa_enabled ? <Badge variant="success">Enabled</Badge> : <Badge variant="secondary">Off</Badge>}
      </CardHeader>
      <CardContent className="space-y-3">
        {me.mfa_enabled ? (
          <form
            className="flex max-w-sm gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("/auth/mfa/disable", { method: "POST", body: { code } });
                toast.success("Two-factor authentication disabled");
                setCode("");
                await refreshMe();
              });
            }}
          >
            <Input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Authentication code" />
            <Button variant="outline" disabled={busy || code.length < 6}>
              Disable
            </Button>
          </form>
        ) : setup ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("/auth/mfa/enable", { method: "POST", body: { code } });
                toast.success("Two-factor authentication enabled");
                setSetup(null);
                setCode("");
                await refreshMe();
              });
            }}
          >
            <p className="text-sm">Add this key to your authenticator app (or open the setup link on your phone), then enter the code it shows.</p>
            <div className="rounded-md bg-muted p-3 font-mono text-sm tracking-wider break-all">{setup.secret}</div>
            <a href={setup.otpauth_uri} className="text-xs text-primary hover:underline">
              Open in authenticator app
            </a>
            <div className="flex max-w-sm gap-2">
              <Input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Authentication code" />
              <Button disabled={busy || code.length < 6}>Verify and enable</Button>
            </div>
          </form>
        ) : (
          <Button
            onClick={() =>
              run(async () => {
                setSetup(await api<{ secret: string; otpauth_uri: string }>("/auth/mfa/setup", { method: "POST" }));
              })
            }
            disabled={busy}
          >
            Set up two-factor authentication
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  const { me } = useSession();
  const [sent, setSent] = useState(false);
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" description="Your account and security. Property and integration settings arrive in later phases." />
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={me.full_name} readOnly />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <div className="flex items-center gap-2">
              <Input value={me.email} readOnly />
              {me.email_verified ? <Badge variant="success">Verified</Badge> : <Badge variant="warning">Unverified</Badge>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Organization</Label>
            <Input value={me.organization.name} readOnly />
          </div>
          <div className="space-y-1.5">
            <Label>Roles</Label>
            <Input value={me.roles.map((r) => r.name).join(", ")} readOnly />
          </div>
          {!me.email_verified && (
            <div className="sm:col-span-2">
              <Button
                variant="outline"
                size="sm"
                disabled={sent}
                onClick={async () => {
                  await api("/auth/resend-verification", { method: "POST" });
                  setSent(true);
                  toast.success("Verification email sent");
                }}
              >
                <MailCheck /> {sent ? "Email sent" : "Resend verification email"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <MfaCard />
    </div>
  );
}
