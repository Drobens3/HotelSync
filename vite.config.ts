/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { supabaseCspPlugin } from "./build/supabaseCsp";

// Only VITE_-prefixed variables reach the browser bundle. Never prefix a secret with VITE_.
export default defineConfig({
  plugins: [react(), tailwindcss(), supabaseCspPlugin()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Vendor split: better caching and no single 500 kB entry chunk.
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@supabase")) return "vendor-supabase";
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return "vendor-react";
          return undefined;
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "netlify/**/*.test.ts", "build/**/*.test.ts"],
    // Folders the Development Agent Console may write to are never executed by the test runner (Vera F8).
    exclude: ["**/node_modules/**", "**/dist/**", "src/components/{dashboard,marketing,weather}/**", "public/**", "docs/**"],
  },
});
