"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

function Verify() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"working" | "ok" | "error">(token ? "working" : "error");
  const [message, setMessage] = useState("This verification link is missing its token.");
  const sent = useRef(false);
  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api("/auth/verify-email", { method: "POST", body: { token } })
      .then(() => setState("ok"))
      .catch((e: Error) => {
        setMessage(e.message);
        setState("error");
      });
  }, [token]);
  return (
    <div className="space-y-3 text-center" role="status">
      <h1 className="text-lg font-semibold">
        {state === "working" ? "Verifying your email…" : state === "ok" ? "Email verified" : "Verification failed"}
      </h1>
      {state === "error" && <p className="text-sm text-muted-foreground">{message}</p>}
      {state !== "working" && <Link href="/app" className="text-sm text-primary hover:underline">Continue to HotelSync</Link>}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
