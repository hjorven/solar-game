import { defineConfig } from "@playwright/test";

const PORT = 4180;
const touch = { hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 90_000,
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: "pc", use: { viewport: { width: 1440, height: 900 } } },
    { name: "laptop", use: { viewport: { width: 1280, height: 720 } } },
    { name: "ipad-quer", use: { viewport: { width: 1180, height: 820 }, ...touch } },
    { name: "ipad-hoch", use: { viewport: { width: 820, height: 1180 }, ...touch } },
    { name: "iphone", use: { viewport: { width: 390, height: 844 }, ...touch } },
    { name: "android-klein", use: { viewport: { width: 360, height: 640 }, ...touch } },
    { name: "handy-quer", use: { viewport: { width: 844, height: 390 }, ...touch } },
  ],
});
