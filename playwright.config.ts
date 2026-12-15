import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

// Projects per browser (plan 5.4 point 2, integration step 2 point 9): "<browser>-<device>".
// Locally only Chromium is installed (the proxy blocks the Firefox/WebKit download): run with
//   npx playwright test --trace off --project "chromium-*"
// CI runs a matrix chromium / firefox / webkit (.github/workflows/ci.yml).
const PORT = 4180;

type Device = { name: string; w: number; h: number; touch: boolean };
/** devices from plan 7.5 */
export const DEVICES: Device[] = [
  { name: "iphone-se", w: 375, h: 553, touch: true },
  { name: "iphone", w: 390, h: 664, touch: true },
  { name: "android-klein", w: 360, h: 640, touch: true },
  { name: "android", w: 412, h: 780, touch: true },
  { name: "handy-quer", w: 844, h: 390, touch: true },
  { name: "ipad-hoch", w: 820, h: 1180, touch: true },
  { name: "ipad-quer", w: 1180, h: 820, touch: true },
  { name: "laptop", w: 1280, h: 720, touch: false },
  { name: "pc", w: 1440, h: 900, touch: false },
  { name: "fullhd", w: 1920, h: 1080, touch: false },
];

const SWIFTSHADER = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
type Browser = "chromium" | "firefox" | "webkit";
const BROWSERS = (process.env.PW_BROWSERS?.split(",") ?? (process.env.CI ? ["chromium", "firefox", "webkit"] : ["chromium"])) as Browser[];
type Project = NonNullable<PlaywrightTestConfig["projects"]>[number];

function projects(browser: Browser): Project[] {
  return DEVICES.map((d) => ({
    name: `${browser}-${d.name}`,
    use: {
      browserName: browser,
      viewport: { width: d.w, height: d.h },
      hasTouch: d.touch,
      // Firefox has no isMobile (plan 5.4); Chromium and WebKit emulate the mobile viewport on touch devices
      isMobile: d.touch && browser !== "firefox",
      // SwiftShader only for Chromium (WebGL2 headless without GPU)
      launchOptions: browser === "chromium" ? { args: SWIFTSHADER } : {},
    },
  }));
}

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 90_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
  },
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // dev server for render-test.html (tests/e2e/scene.spec.ts), which is not part of the build
      command: "npx vite --port 4181 --strictPort",
      url: "http://localhost:4181/render-test.html",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  // locally only Chromium (installed); in CI all three, selected per matrix job with --project "<browser>-*".
  // PW_BROWSERS=chromium,firefox overrides.
  projects: BROWSERS.flatMap((b) => projects(b)),
});
