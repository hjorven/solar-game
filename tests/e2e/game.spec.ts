import { expect, test } from "@playwright/test";
import { forward, noOverflow, open, showTab, state, tapScene } from "./helpers.ts";

const realErrors = (e: string[]) => e.filter((x) => !/GPU stall|ReadPixels|WebGL: INVALID|swiftshader/i.test(x));

test("first purchase within 10 s, taps count", async ({ page }) => {
  const errors = await open(page);
  const t0 = Date.now();
  const before = (await state(page)).run.taps;
  await showTab(page, "build");
  const buy = page.locator('.row[data-id="cell"] .buy');
  for (let i = 0; i < 40 && (await buy.evaluate((b) => b.classList.contains("off"))); i++) await tapScene(page, 3);
  await buy.click();
  const s = await state(page);
  expect(s.run.taps).toBeGreaterThan(before);
  expect(s.gen.cell).toBeGreaterThanOrEqual(2); // one cell at start
  expect(Date.now() - t0).toBeLessThan(10_000);
  expect(realErrors(errors)).toEqual([]);
});

test("language switch without reload", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^(Menu|Menü)$/ }).click();
  await page.getByRole("button", { name: "Deutsch" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await page.keyboard.press("Escape");
  await showTab(page, "build");
  await expect(page.locator("#p-build .panel-head").first()).toContainText("Bauen");
  await expect(page.locator('.row[data-id="cell"] .name')).toContainText("Solarzelle");
});

test("reload keeps state", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const s = (window as any).__solar.state;
    s.E = 5000;
  });
  await showTab(page, "build");
  await page.locator('.row[data-id="cell"] .buy').click();
  await page.locator('.row[data-id="cell"] .buy').click();
  await page.evaluate(() => (window as any).__solar.save());
  const n = (await state(page)).gen.cell;
  await page.reload();
  await page.waitForFunction(() => (window as any).__solar?.state);
  expect((await state(page)).gen.cell).toBe(n);
});

test("layout: no overflow, hit areas, font sizes", async ({ page }, info) => {
  const errors = await open(page);
  await noOverflow(page);
  const touch = info.project.use.hasTouch;
  const small = await page.evaluate((touch) => {
    const out: string[] = [];
    const min = touch ? 48 : 32;
    for (const el of document.querySelectorAll<HTMLElement>("#app button, #app input[type=range], #app [role=tab]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      // hit area may be extended by a pseudo element (class handle-hit)
      if (el.classList.contains("handle-hit")) continue;
      const hgt = el.matches("input[type=range]") ? Math.max(r.height, 0) : r.height;
      if (hgt + 0.5 < min || r.width + 0.5 < min) out.push(`${el.className || el.tagName} ${Math.round(r.width)}x${Math.round(hgt)} "${el.textContent?.trim().slice(0, 20)}"`);
    }
    const tiny: string[] = [];
    const walker = document.createTreeWalker(document.getElementById("app")!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const p = n.parentElement!;
      const r = p.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fs = parseFloat(getComputedStyle(p).fontSize);
      if (fs < 11) tiny.push(`${p.className || p.tagName} ${fs}px "${n.textContent.trim().slice(0, 20)}"`);
    }
    return { out, tiny };
  }, !!touch);
  expect(small.out, "hit areas").toEqual([]);
  expect(small.tiny, "font sizes").toEqual([]);
  expect(realErrors(errors)).toEqual([]);
});

test("pseudo language +40 % does not overflow", async ({ page }) => {
  await open(page, "?pseudo=1");
  await noOverflow(page);
  for (const tab of ["projects", "build"] as const) {
    await showTab(page, tab);
    await noOverflow(page);
  }
});

test("dial by keyboard (phase 5)", async ({ page }, info) => {
  test.skip(info.project.name !== "pc" && info.project.name !== "iphone", "one desktop and one phone run");
  await open(page, "?debug=1");
  await forward(page, "s.phase >= 5 && !!s.rep");
  await showTab(page, "swarm");
  const range = page.locator('#p-swarm input[type="range"]').first();
  await range.focus();
  const d0 = (await state(page)).dial;
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(150);
  const d1 = (await state(page)).dial;
  expect(d1).toBeLessThan(d0);
  await expect(range).toHaveAttribute("aria-valuetext", /.+/);
  await noOverflow(page);
});

test("absence shows welcome back", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const s = (window as any).__solar.state;
    s.E = 2000;
  });
  await showTab(page, "build");
  await page.locator('.row[data-id="cell"] .buy').click();
  await page.addInitScript(() => {
    if (sessionStorage.getItem("shifted")) return;
    sessionStorage.setItem("shifted", "1");
    const k = "solarsails.save.v1";
    const f = JSON.parse(localStorage.getItem(k)!);
    f.savedAt -= 2 * 3600 * 1000;
    localStorage.setItem(k, JSON.stringify(f));
  });
  await page.reload();
  const modal = page.locator(".modal:has(.welcome-lines)");
  await expect(modal).toBeVisible({ timeout: 10_000 });
  await expect(modal).toContainText(/2 h|1 h 59/);
});

test("prestige via debug state", async ({ page }, info) => {
  test.skip(!["pc", "iphone", "ipad-hoch"].includes(info.project.name), "three layouts");
  const errors = await open(page, "?debug=1");
  await forward(page, "s.done");
  await page.locator(".goal").first().click();
  const modal = page.locator(".modal");
  await expect(modal.first()).toBeVisible();
  const go = page.locator(".modal button.primary").last();
  await expect(go).toBeDisabled();
  await page.waitForTimeout(1700);
  const cards = page.locator(".modal .card:not([disabled])");
  if (await cards.count()) await cards.first().click();
  await expect(go).toBeEnabled();
  await go.click();
  await page.waitForTimeout(500);
  const s = await state(page);
  expect(s.star.n).toBe(2);
  await noOverflow(page);
  expect(realErrors(errors)).toEqual([]);
});

test("second tab is locked out and can take over", async ({ page, context }, info) => {
  test.skip(info.project.name !== "pc", "once");
  await open(page);
  const p2 = await context.newPage();
  await p2.goto("/");
  await expect(p2.getByRole("button", { name: /Play here|Hier spielen/ })).toBeVisible({ timeout: 10_000 });
  await p2.getByRole("button", { name: /Play here|Hier spielen/ }).click();
  await expect(p2.getByRole("button", { name: /Play here|Hier spielen/ })).toBeHidden();
  await expect(page.getByRole("button", { name: /Play here|Hier spielen/ })).toBeVisible({ timeout: 10_000 });
});
