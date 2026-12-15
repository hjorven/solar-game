// Core flows on the wired game (integration step 2): first purchase, language, saving, layout basics,
// absence, star change, tab lock, the final act surviving a reload.
import { expect, test } from "@playwright/test";
import { dev, forward, noOverflow, open, openFixture, openMore, realErrors, state, story, tapScene, unfold } from "./helpers.ts";

test("first purchase within 15 s of the first picture, taps count", async ({ page }) => {
  const errors = await open(page);
  const t0 = Date.now();
  await unfold(page);
  const buy = page.locator('.dock .dbtn[data-id="cell"]');
  await expect(buy).toBeVisible();
  for (let i = 0; i < 60 && !(await buy.evaluate((b) => b.classList.contains("ok"))); i++) await tapScene(page, 2);
  await buy.click();
  const s = await state(page);
  expect(s.run.taps).toBeGreaterThan(0);
  expect(s.gen.cell).toBeGreaterThanOrEqual(2); // one cell at start
  expect(Date.now() - t0).toBeLessThan(15_000);
  expect(realErrors(errors)).toEqual([]);
});

test("language switch without reload: goal row and radio line follow", async ({ page }) => {
  await open(page);
  await unfold(page);
  await page.locator(".menu-btn").click();
  await page.getByRole("button", { name: "Deutsch" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await page.keyboard.press("Escape");
  await expect(page.locator(".goalrow")).toContainText("Solarzelle");
  await expect(page.locator(".radio")).toContainText(/KIRUNA/);
  await expect(page.locator(".radio")).not.toContainText(/Panel open|joules/);
});

test("reload keeps state and the unfolded panel", async ({ page }) => {
  await open(page);
  await unfold(page);
  await page.evaluate(() => ((window as any).__solar.state.E = 5000));
  const buy = page.locator('.dock .dbtn[data-id="cell"]');
  await buy.click();
  await buy.click();
  await page.evaluate(() => (window as any).__solar.save());
  const n = (await state(page)).gen.cell;
  await page.reload();
  await page.waitForFunction(() => (window as any).__solar?.story);
  expect((await state(page)).gen.cell).toBe(n);
  expect((await story(page)).clockRunning).toBe(true);
});

test("layout: no overflow, hit areas, font sizes (phase 2)", async ({ page }, info) => {
  const errors = await openFixture(page, "p2");
  await noOverflow(page);
  const touch = info.project.use.hasTouch;
  const res = await page.evaluate((touch) => {
    const out: string[] = [];
    const min = touch ? 48 : 44;
    for (const el of document.querySelectorAll<HTMLElement>("#app button, #app input[type=range], #app [role=tab]")) {
      if (el.closest(".sr") || el.classList.contains("sr")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      // hit areas extended by a pseudo element are measured in layout.spec.ts
      if (el.classList.contains("hit48") || el.classList.contains("handle-hit") || el.classList.contains("zb")) continue;
      if (r.height + 0.5 < min || r.width + 0.5 < min) out.push(`${el.className || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)} "${el.textContent?.trim().slice(0, 20)}"`);
    }
    const tiny: string[] = [];
    const walker = document.createTreeWalker(document.getElementById("app")!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const p = n.parentElement!;
      if (p.closest(".sr")) continue;
      const r = p.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fs = parseFloat(getComputedStyle(p).fontSize);
      if (fs < 11) tiny.push(`${p.className || p.tagName} ${fs}px "${n.textContent.trim().slice(0, 20)}"`);
    }
    return { out, tiny };
  }, !!touch);
  expect(res.out, "hit areas").toEqual([]);
  expect(res.tiny, "font sizes").toEqual([]);
  expect(realErrors(errors)).toEqual([]);
});

test("pseudo language +40 % does not overflow", async ({ page }) => {
  await openFixture(page, "p2", "?pseudo=1");
  await noOverflow(page);
  for (const tab of ["projects", "build"] as const) {
    await openMore(page, tab);
    await noOverflow(page);
  }
});

test("dial by keyboard (phase 5)", async ({ page }, info) => {
  test.skip(!["pc", "iphone"].includes(dev(info)), "one desktop and one phone run");
  await openFixture(page, "p5ring3");
  await openMore(page, "swarm");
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

test("absence: welcome back, then the 'back' radio line", async ({ page }) => {
  await openFixture(page, "p2", "", { awayS: 2 * 3600 });
  const modal = page.locator(".modal:has(.welcome-lines)");
  await expect(modal).toBeVisible({ timeout: 10_000 });
  await expect(modal).toContainText(/2 h|1 h 59/);
  await page.locator(".modal button.primary").click();
  // the return line has priority 3 but may wait behind other priority-3 lines of the save (about 10 s each)
  await expect(page.locator(".radio")).toContainText(/Dark for|Still seit/, { timeout: 60_000 });
});

test("star change through the launch sheet", async ({ page }, info) => {
  test.skip(!["pc", "iphone", "ipad-hoch", "handy-quer"].includes(dev(info)), "four layouts");
  const errors = await openFixture(page, "wrap");
  await expect(page.locator(".goalrow")).toContainText(/LAUNCH|SAAT|Launch|Saat/i, { timeout: 15_000 });
  await page.locator(".goalrow").click();
  const go = page.locator("#p-launch .stamp-btn");
  await expect(go).toBeVisible();
  await expect(page.locator("#p-launch")).toContainText(/KEEPS|BLEIBT/i);
  await go.click();
  await page.waitForTimeout(600);
  const s = await state(page);
  expect(s.star.n).toBe(2);
  await expect(page.locator(".radio")).toContainText(/\S/, { timeout: 10_000 });
  await noOverflow(page);
  expect(realErrors(errors)).toEqual([]);
});

test("final act: fin.2 is not lost by a reload", async ({ page }, info) => {
  test.skip(dev(info) !== "iphone", "once");
  await openFixture(page, "final");
  const pend = (await state(page)).meta.story.pending.map((p: { line: string }) => p.line);
  expect(pend).toContain("fin.2");
  await page.evaluate(() => (window as any).__solar.setSpeed(8));
  await expect
    .poll(async () => (await page.evaluate(() => (window as any).__solar.storyDirector().save().seen as string[])).includes("fin.2"), { timeout: 30_000 })
    .toBe(true);
});

test("second tab is locked out and can take over", async ({ page, context }, info) => {
  test.skip(dev(info) !== "pc", "once");
  await open(page);
  const p2 = await context.newPage();
  await p2.goto("/");
  await expect(p2.getByRole("button", { name: /Play here|Hier spielen/ })).toBeVisible({ timeout: 10_000 });
  await p2.getByRole("button", { name: /Play here|Hier spielen/ }).click();
  await expect(p2.getByRole("button", { name: /Play here|Hier spielen/ })).toBeHidden();
  await expect(page.getByRole("button", { name: /Play here|Hier spielen/ })).toBeVisible({ timeout: 10_000 });
});

test("debug fast forward still works with the story layer", async ({ page }, info) => {
  test.skip(dev(info) !== "pc", "once");
  const errors = await open(page, "?debug=1");
  await unfold(page);
  await forward(page, "s.phase >= 3");
  await expect.poll(async () => (await story(page)).unlocks instanceof Object).toBe(true);
  await expect(page.locator('.hud [data-stat="mass"]')).toBeVisible({ timeout: 5000 });
  expect(realErrors(errors)).toEqual([]);
});
