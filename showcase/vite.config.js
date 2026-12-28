import { defineConfig } from "vite";

export default defineConfig({
  root: "showcase",
  esbuild: { jsx: "automatic" },
  build: { outDir: "dist", target: "es2022" },
});
