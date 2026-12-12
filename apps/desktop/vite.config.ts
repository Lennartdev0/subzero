import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import pkg from "./package.json" with { type: "json" };

// Tauri expects a fixed dev port; the same build also runs as the server's web UI.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 1420, strictPort: true, host: process.env.TAURI_DEV_HOST || "localhost" },
  build: { target: "chrome110", outDir: "dist", chunkSizeWarningLimit: 1500 },
});
