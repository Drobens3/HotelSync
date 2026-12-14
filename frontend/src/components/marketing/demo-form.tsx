"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

/** Sends a demo request or contact message to POST /public/demo-requests. */
export function DemoForm({ kind }: { kind: "demo" | "contact" }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    Object.keys(data).forEach((k) => data[k] === "" && delete data[k]);
    setState("sending");
    setError(null);
    try {
      await api("/public/demo-requests", { method: "POST", body: { ...data, kind } });
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <div role="status" className="flex flex-col items-center gap-2 rounded-lg border bg-card p-8 text-center">
        <CheckCircle2 className="size-8 text-success" />
        <p className="font-medium">Thank you — we received your {kind === "demo" ? "demo request" : "message"}.</p>
        <p className="text-sm text-muted-foreground">Our team will reply by email.</p>
      </div>
    );
  }

  const id = (n: string) => `${kind}-${n}`;
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border bg-card p-5 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={id("name")}>Full name</Label>
        <Input id={id("name")} name="full_name" required maxLength={200} autoComplete="name" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("email")}>Work email</Label>
        <Input id={id("email")} name="email" type="email" required autoComplete="email" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("company")}>Hotel or company</Label>
        <Input id={id("company")} name="company" required maxLength={200} autoComplete="organization" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("phone")}>Phone (optional)</Label>
        <Input id={id("phone")} name="phone" maxLength={40} autoComplete="tel" />
      </div>
      {kind === "demo" && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={id("props")}>Number of properties</Label>
            <Input id={id("props")} name="property_count" maxLength={20} placeholder="e.g. 3" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id("rooms")}>Total rooms</Label>
            <Input id={id("rooms")} name="room_count" maxLength={20} placeholder="e.g. 240" />
          </div>
        </>
      )}
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={id("message")}>{kind === "demo" ? "What would you like to see?" : "Message"}</Label>
        <Textarea id={id("message")} name="message" maxLength={2000} required={kind === "contact"} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : kind === "demo" ? "Request a demo" : "Send message"}
        </Button>
      </div>
    </form>
  );
}
