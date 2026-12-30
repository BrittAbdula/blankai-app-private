import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { imageCheck } from "./server/imageCheck";
import { imageCheckPath } from "./shared/openaiImage";
import { defineConfig } from "vite";
import { heicFullRange } from "./scripts/vite-heic-full-range";
import { stripMediapipeLogging } from "./scripts/vite-strip-mediapipe-logging";

export default defineConfig(({ command }) => ({
  // jsx-loc adds data-loc="file:line" attributes for visual editing. Keep it
  // out of production builds so the prerendered HTML stays lean.
  plugins: [
    react(),
    {
      name: "openai-image-check",
      configureServer(server) {
        server.middlewares.use(imageCheckPath, imageCheck);
      },
      configurePreviewServer(server) {
        server.middlewares.use(imageCheckPath, imageCheck);
      },
    },
    tailwindcss(),
    heicFullRange(),
    stripMediapipeLogging(),
    ...(command === "serve" ? [jsxLocPlugin()] : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Keep shared icons in one request instead of many sub-kilobyte chunks.
        manualChunks(id) {
          if (id.includes("/node_modules/lucide-react/")) return "icons";
        },
      },
    },
  },
  server: {
    port: 3000,
    strictPort: false, // Will find next available port if 3000 is busy
    host: true,
    allowedHosts: ["localhost", "127.0.0.1"],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
}));
