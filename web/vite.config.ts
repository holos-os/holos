import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Host stays as the browser sent it, so the server sees the same origin as in
// production.
const server = { target: "http://127.0.0.1:8080", changeOrigin: false };

export default defineConfig({
  // The router plugin must come before React's. Its options are in tsr.config.json.
  plugins: [tanstackRouter(), react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    // The content security policy does not allow fonts or scripts from data: URLs.
    assetsInlineLimit: 0,
    // The first browsers with light-dark() and :has(), which styles.css relies on.
    // For older ones, Vite would rewrite light-dark() in a way that lib/accent.ts
    // cannot.
    cssTarget: ["chrome123", "edge123", "firefox121", "safari17.5", "ios17.5"],
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "^/api/": server,
      "^/auth/": server,
    },
  },
  test: {
    // Playwright runs the tests in e2e.
    dir: "src",
    environment: "jsdom",
    restoreMocks: true,
    // Leaves room for the waits in src/test/render-app.tsx.
    testTimeout: 30_000,
  },
});
