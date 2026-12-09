import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Solo localhost (wifi público): nada de host 0.0.0.0. En modo real, /api va a la API local.
export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, proxy: { "/api": "http://127.0.0.1:8787" } },
  preview: { host: "127.0.0.1" },
});
