import { expect, test } from "@playwright/test";
import { dev, open, openFixture, openMore, state, tapScene } from "./helpers.ts";

// critical findings of the UI review (ui-pruefung.md), on the new UI

test("first seconds: radio asks to unfold, nothing else but header and scene", async ({ page }) => {
  await open(page);
  await expect(page.locator(".radio").first()).toContainText(/Tap your panel|Tipp aufs Paneel/i, { timeout: 6000 });
  for (const sel of [".dock", ".goalrow", ".scale"]) expect(await page.locator(sel).first().isVisible()).toBe(false);
});

test("small phone: at least 3 build rows fully visible in the sheet", async ({ page }, info) => {
  // 375 x 553 (Safari with bars) has room for 2.5 rows only; the list scrolls there
  test.skip(!["android-klein", "iphone", "android"].includes(dev(info)), "phones from 640 px height");
  await openFixture(page, "p2");
  await openMore(page, "build");
  await page.waitForTimeout(400);
  const n = await page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".sheet")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>("#p-build .row")].filter((r) => {
      const b = r.getBoundingClientRect();
      return b.height > 0 && b.top >= sheet.top && b.bottom <= Math.min(sheet.bottom, innerHeight) + 1;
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
    test.skip(dev(info) !== "iphone", "iphone only");
    await page.clock.install();
    await open(page);
    await page.evaluate(() => (window as any).__solar.save());
    await page.reload();
    await page.waitForFunction(() => (window as any).__solar?.state);
    await page.clock.runFor(40_000);
    await expect(page.locator(".bands .top-band")).toHaveCount(0);
  });
  test("storage band does appear on a later visit (control)", async ({ page }, info) => {
    test.skip(dev(info) !== "iphone", "iphone only");
    await page.clock.install();
    await openFixture(page, "p2");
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

test("taps still count in phase 2", async ({ page }, info) => {
  test.skip(dev(info) !== "pc", "one viewport is enough");
  await openFixture(page, "p2");
  const s0 = await state(page);
  await tapScene(page, 5);
  const s1 = await state(page);
  expect(s1.run.taps).toBeGreaterThan(s0.run.taps);
});
