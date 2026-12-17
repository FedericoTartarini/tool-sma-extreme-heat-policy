import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // Node 25 and later define their own global `localStorage`, which is
    // undefined unless Node is given a storage file. It hides jsdom's
    // `window.localStorage`, so tests that read storage fail. Turning Node's
    // version off lets jsdom provide it again.
    execArgv: ["--no-experimental-webstorage"],
  },
});
