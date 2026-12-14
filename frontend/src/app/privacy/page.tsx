import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
        <div role="note" className="mt-6 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          Placeholder. This document has not been drafted or reviewed by counsel yet and is not a binding privacy notice.
          It must be replaced before HotelSync is offered to customers.
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
