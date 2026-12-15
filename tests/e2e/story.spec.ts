// Team A, E2E for the story layer (plan 03, team-a.md acceptance A 3).
// Wired in step 2 of the lead (story in src/main.ts, radio line and log book from Team B).
// Selectors from Team B (src/ui/radio.ts, src/ui/logbook.ts): radio line `.radio`, log book `#p-log.logbook`.
import { expect, test } from "@playwright/test";
import { state, tapScene } from "./helpers.ts";

const radio = (page: import("@playwright/test").Page) => page.locator(".radio").first();

test.describe("story", () => {

  test("fresh page: a KIRUNA radio line within 2 s, clock stands", async ({ page }) => {
    await page.goto("/");
    await expect(radio(page)).toContainText("KIRUNA", { timeout: 2000 });
    const t0 = (await state(page)).t;
    await page.waitForTimeout(1500);
    expect((await state(page)).t).toBe(t0);
  });

  test("a tap on the scene starts the clock", async ({ page }) => {
    await page.goto("/");
    await expect(radio(page)).toContainText("KIRUNA", { timeout: 2000 });
    await tapScene(page, 1);
    await page.waitForTimeout(1200);
    expect((await state(page)).t).toBeGreaterThan(0.5);
  });

  test("tapping the radio line opens the log book", async ({ page }) => {
    await page.goto("/");
    await expect(radio(page)).toContainText("KIRUNA", { timeout: 2000 });
    await radio(page).click();
    await expect(page.locator("#p-log").first()).toBeVisible();
    await expect(page.locator("#p-log").first()).toContainText("SAIL-1");
  });
});
