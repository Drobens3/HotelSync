import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import "./index.css";
import { isConfigured } from "./lib/supabase";
import { registerServiceWorker } from "./pwa/register";

const root = createRoot(document.getElementById("root")!);

if (!isConfigured) {
  root.render(
    <StrictMode>
      <main className="mx-auto grid min-h-screen max-w-lg content-center gap-3 p-6">
        <h1 className="text-2xl font-bold">HotelSync is not configured</h1>
        <p role="alert" className="rounded-xl border border-danger bg-danger-bg p-4 text-danger-fg">
          The app cannot start because <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> are not set. See <code>docs/ENVIRONMENT.md</code>.
        </p>
      </main>
    </StrictMode>,
  );
} else {
  // Imported lazily so the router (and the Supabase client) are only created when configured.
  void import("./router").then(({ createAppRouter }) => {
    root.render(
      <StrictMode>
        <RouterProvider router={createAppRouter()} />
      </StrictMode>,
    );
  });
}

// Service worker: production builds only, so dev/HMR never serves stale cached code.
if (import.meta.env.PROD) void registerServiceWorker();
