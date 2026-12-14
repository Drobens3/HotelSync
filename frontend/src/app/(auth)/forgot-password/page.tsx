"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api("/auth/password-reset/request", { method: "POST", body: { email } });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  if (done)
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-lg font-semibold">Check your email</h1>
        <p className="text-sm text-muted-foreground">If an account exists for {email}, we sent a link to reset your password. It expires in 60 minutes.</p>
        <Link href="/sign-in" className="text-sm text-primary hover:underline">Back to sign in</Link>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Reset your password</h1>
        <p className="text-sm text-muted-foreground">We&apos;ll email you a reset link.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full">Send reset link</Button>
      <p className="text-center text-sm"><Link href="/sign-in" className="text-primary hover:underline">Back to sign in</Link></p>
    </form>
  );
}
