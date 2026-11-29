import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  plugins: [preact(), tailwindcss()],
  // The cursor is imported from the portfolio's own src/.
  server: { fs: { allow: [resolve(import.meta.dirname, "../..")] } },
  build: {
    outDir: resolve(import.meta.dirname, "../../dist/nexus"),
    emptyOutDir: true,
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
