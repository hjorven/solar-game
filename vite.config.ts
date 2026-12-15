import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  build: { target: "es2022", assetsInlineLimit: 0, sourcemap: false, reportCompressedSize: true, chunkSizeWarningLimit: 800 },
  test: { include: ["tests/unit/**/*.test.ts", "tests/balance/**/*.test.ts", "src/**/*.test.ts", "tests/fixtures/**/*.test.ts"], testTimeout: 600_000 },
} as any);
