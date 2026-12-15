import { expect, test } from "@playwright/test";
import { forward, open, showTab, state, tapScene } from "./helpers.ts";

// critical findings of the UI review (ui-pruefung.md)

test("tap hint appears in the first seconds", async ({ page }) => {
  await open(page);
  await expect(page.locator(".goal .hint, .hint").first()).toContainText(/Tap the panel|Tippe aufs Paneel/i, { timeout: 5000 });
});

test("small phone: at least 3 build rows fully visible", async ({ page }, info) => {
  test.skip(info.project.name !== "android-klein" && info.project.name !== "iphone", "phone only");
  await open(page);
  await showTab(page, "build");
  await page.waitForTimeout(400);
  const n = await page.evaluate(() => {
    const tabs = document.querySelector<HTMLElement>("[role=tablist]");
    const bottom = tabs ? tabs.getBoundingClientRect().top : innerHeight;
    return [...document.querySelectorAll<HTMLElement>("#p-build .row")].filter((r) => {
      const b = r.getBoundingClientRect();
      return b.height > 0 && b.top >= 0 && b.bottom <= bottom + 1;
    }).length;
  });
  expect(n).toBeGreaterThanOrEqual(3);
});

test.describe("iOS Safari", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  test("no storage band in the first session", async ({ page }, info) => {
    test.skip(info.project.name !== "iphone", "iphone only");
    await page.clock.install();
    await open(page);
    await page.evaluate(() => (window as any).__solar.save());
    await page.reload();
    await page.waitForFunction(() => (window as any).__solar?.state);
    await page.clock.runFor(40_000);
    await expect(page.locator(".bands .top-band")).toHaveCount(0);
  });
  test("storage band does appear on a later visit (control)", async ({ page }, info) => {
    test.skip(info.project.name !== "iphone", "iphone only");
    await page.clock.install();
    await open(page, "?debug=1");
    await forward(page, "s.phase >= 2");
    await page.evaluate(() => {
      const w = window as any;
      w.__solar.state.meta.totals.playTime = 700;
      w.__solar.save();
    });
    await page.reload();
    await page.waitForFunction(() => (window as any).__solar?.state);
    await page.clock.runFor(40_000);
    await expect(page.locator(".bands .top-band")).toHaveCount(1);
  });
});

test("taps still count after 5 minutes", async ({ page }, info) => {
  test.skip(info.project.name !== "pc", "one viewport is enough");
  await open(page, "?debug=1");
  await forward(page, "s.t > 300");
  const s0 = await state(page);
  expect(s0.t).toBeGreaterThan(300);
  await tapScene(page, 5);
  const s1 = await state(page);
  expect(s1.run.taps).toBeGreaterThan(s0.run.taps);
});
