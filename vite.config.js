import { defineConfig } from "vite";

export default defineConfig({
  root: "ui",
  publicDir: false,
  esbuild: { jsx: "automatic" },
  worker: { format: "es" },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022" },
});
