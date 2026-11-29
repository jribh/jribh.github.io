import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  plugins: [preact(), tailwindcss()],
  build: {
    outDir: resolve(import.meta.dirname, "../../dist/nexus"),
    emptyOutDir: true,
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
