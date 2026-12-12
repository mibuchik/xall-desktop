import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "dist",
    target: "esnext",
    emptyOutDir: true,
  },
  test: {
    exclude: [...configDefaults.exclude, "**/.claude/**"],
  },
  server: {
    port: 5179,
    strictPort: true,
  },
});
