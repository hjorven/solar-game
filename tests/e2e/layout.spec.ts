// Team B acceptance (plan 7.3, team-b.md "Abnahme B" point 2 and 4): style rules, scene size by formula,
// hit areas, nothing over the scene, no text overflow, first picture, fonts. Runs on the wired game with fixtures.
import { expect, test, type Page } from "@playwright/test";
import { openFixture, openMore, type Fixture } from "./helpers.ts";

type Box = { x: number; y: number; w: number; h: number };

/** real game states (fixtures from the lead, tests/fixtures) instead of the former ?storydemo mirror */
async function openDemo(page: Page, scenario: string) {
  const fx: Record<string, Fixture> = { p1: "p1", p2: "p2", sheet: "p2", p3: "p3order", p5: "p5ring3", wrap: "wrap" };
  if (scenario === "fresh") {
    await page.goto("/");
    await page.waitForFunction(() => document.querySelector(".hud") && (window as any).__solar?.story);
  } else await openFixture(page, fx[scenario]);
  if (scenario === "sheet") await openMore(page, "build");
  if (scenario === "wrap") {
    await expect(page.locator(".goalrow")).toBeVisible({ timeout: 15_000 });
    await page.locator(".goalrow").click();
  }
  await page.waitForTimeout(700);
}

const isTouch = (page: Page) => page.evaluate(() => document.documentElement.classList.contains("touch"));

/** expected scene rectangle by the formulas of plan 3.1 to 3.3 (safe areas are 0 in Chromium) */
async function expected(page: Page): Promise<{ mode: string; h: number; w: number }> {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const H = document.documentElement.clientHeight;
    const vis = (s: string) => {
      const e = document.querySelector(s) as HTMLElement | null;
      return !!e && !e.hidden && e.getBoundingClientRect().height > 0;
    };
    const offer = vis(".offer") ? 48 : 0;
    const dial = vis(".dialrow") ? 48 : 0;
    // before goal row and dock appear, the scene reaches down to the bottom edge (review fix: no empty band)
    const early = !vis(".goalrow") && !vis(".dock");
    if (H >= W && W < 600) return { mode: "phone", w: W, h: early ? H - 44 : H - 44 - 40 - 72 - 6 - offer - dial };
    if (W > H && H < 500) return { mode: "phone-land", w: W - Math.min(360, Math.max(300, Math.round(0.4 * W))), h: H };
    if (H >= W) return { mode: "tablet", w: W, h: early ? H - 48 : H - 48 - 44 - 300 - offer - dial };
    return { mode: "wide", w: W - (W < 900 ? 320 : W < 1400 ? 380 : 400), h: H };
  });
}

for (const scenario of ["fresh", "p1", "p2", "sheet", "p3", "p5", "wrap"]) {
  test(`layout rules · ${scenario}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await openDemo(page, scenario);

    // 1. no rounded corners, no gradients (all elements and their pseudo elements)
    const style = await page.evaluate(() => {
      const bad: string[] = [];
      for (const el of [document.documentElement, ...document.querySelectorAll("*")]) {
        for (const pseudo of [null, "::before", "::after"]) {
          const cs = getComputedStyle(el, pseudo);
          const name = el.tagName + "." + (el.getAttribute("class") ?? "") + (pseudo ?? "");
          for (const k of ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius"] as const)
            if (cs[k] && parseFloat(cs[k]) !== 0) bad.push(`${name} ${k}=${cs[k]}`);
          if (/gradient/.test(cs.backgroundImage)) bad.push(`${name} gradient`);
        }
      }
      return bad;
    });
    expect(style).toEqual([]);

    // 2. scene size by the formula (± 2 px)
    const exp = await expected(page);
    const got = await page.evaluate(() => {
      const r = document.querySelector(".scene-area")!.getBoundingClientRect();
      return { mode: document.getElementById("app")!.dataset.mode, w: r.width, h: r.height };
    });
    expect(got.mode).toBe(exp.mode);
    expect(Math.abs(got.h - exp.h), `scene h ${got.h} vs ${exp.h}`).toBeLessThanOrEqual(2);
    expect(Math.abs(got.w - exp.w), `scene w ${got.w} vs ${exp.w}`).toBeLessThanOrEqual(2);

    // 3. hit areas of all visible buttons >= 44 (touch: 48), measured with elementFromPoint (incl. ::before)
    const need = (await isTouch(page)) ? 48 : 44;
    const small = await page.evaluate((need) => {
      const out: string[] = [];
      const els = [...document.querySelectorAll<HTMLElement>("button, [role=button]")].filter((b) => {
        if (b.closest(".sr") || b.classList.contains("sr")) return false;
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0;
      });
      for (const b of els) {
        const r = b.getBoundingClientRect();
        if (r.width >= need - 0.5 && r.height >= need - 0.5) continue;
        // measure the real hit area from the centre outwards (::before included); the screen edge ends a hit area
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hits = (x: number, y: number) => {
          const e = document.elementFromPoint(x, y);
          return !!e && (e === b || b.contains(e));
        };
        const reach = (dx: number, dy: number) => {
          let d = 0;
          for (let k = 1; k <= need; k++) {
            const x = cx + dx * k, y = cy + dy * k;
            if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return need;
            if (!hits(x, y)) break;
            d = k;
          }
          return d;
        };
        const hw = reach(-1, 0) + reach(1, 0) + 1;
        const hh = reach(0, -1) + reach(0, 1) + 1;
        const ok = hw >= need - 1 && hh >= need - 1;
        if (!ok) out.push(`${b.className || b.textContent} ${Math.round(r.width)}x${Math.round(r.height)} hit ${Math.min(hw, 99)}x${Math.min(hh, 99)}`);
      }
      return out;
    }, need);
    expect(small).toEqual([]);

    // 4. nothing over the scene except radio line and scale; with an open sheet at least 45 % stays visible
    const over = await page.evaluate(() => {
      const scene = document.querySelector(".scene-area") as HTMLElement;
      const s = scene.getBoundingClientRect();
      const allowed = (e: Element) => !!e.closest(".radio, .scale") || e.closest(".scene-area") === scene;
      const bad: string[] = [];
      let sheetTop = s.bottom;
      for (const e of document.body.querySelectorAll<HTMLElement>("#app *, body > *")) {
        if (e.id === "app" || e.contains(scene) || allowed(e)) continue;
        if (e.closest(".sr") || e.closest("[hidden]")) continue;
        const cs = getComputedStyle(e);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const ix = Math.min(r.right, s.right) - Math.max(r.left, s.left);
        const iy = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
        if (ix <= 0.5 || iy <= 0.5) continue;
        const sheet = e.closest(".sheet");
        if (sheet) {
          sheetTop = Math.min(sheetTop, sheet.getBoundingClientRect().top);
          continue;
        }
        bad.push(`${e.tagName}.${e.className}`);
      }
      return { bad, rest: (sheetTop - s.top) / innerHeight, sheetOver: sheetTop < s.bottom };
    });
    expect(over.bad).toEqual([]);
    if (over.sheetOver) expect(over.rest).toBeGreaterThanOrEqual(0.45 * 0.99);

    // 6. first picture: the scene takes at least 70 % of the height on phones
    if (scenario === "fresh" && got.mode === "phone") {
      const share = await page.evaluate(() => document.querySelector(".scene-area")!.getBoundingClientRect().height / innerHeight);
      expect(share).toBeGreaterThanOrEqual(0.7);
    }
    expect(errors).toEqual([]);
  });
}

test("DE 360 x 640, phase 3: no text overflow in header, goal row and dock", async ({ browser }, info) => {
  test.skip(info.project.use.viewport?.width !== 360, "only on the small Android profile");
  const { browserName: _b, launchOptions: _l, ...use } = info.project.use as Record<string, unknown>;
  const ctx = await browser.newContext({ ...(use as object), locale: "de-DE" });
  const page = await ctx.newPage();
  await openDemo(page, "p3");
  const res = await page.evaluate(() => {
    const els = [document.querySelector(".hud"), document.querySelector(".goalrow"), ...document.querySelectorAll(".dock .dbtn:not(.empty)"), ...document.querySelectorAll(".dock .dbtn .bl > span")] as HTMLElement[];
    return els.filter((e) => e && !e.hidden).map((e) => ({ c: e.className, sw: e.scrollWidth, cw: e.clientWidth }));
  });
  expect(res.length).toBeGreaterThan(3);
  for (const r of res) expect(r.sw, r.c).toBeLessThanOrEqual(r.cw);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("de");
  await ctx.close();
});

test("fonts: Big Shoulders Stencil loads, no Instrument Serif or Inter Tight", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => {
    if (/\.woff2?$/.test(r.url())) fonts.push(r.url());
  });
  await openDemo(page, "fresh");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('700 32px "Big Shoulders Stencil"'))).toBe(true);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Big Shoulders Stencil") && f.status === "loaded"))).toBe(true);
  expect(fonts.filter((u) => /instrument|inter-tight/i.test(u))).toEqual([]);
});

test("?debug=layout shows viewport, visualViewport, safe areas, mode and scene rect", async ({ page }) => {
  await page.goto("/?debug=layout");
  await page.waitForSelector(".debug-layout");
  const txt = await page.locator(".debug-layout").textContent();
  for (const k of ["layout viewport", "visualViewport", "safe area", "mode ", "scene "]) expect(txt).toContain(k);
});

test("the hidden button (keyboard) unfolds; radio tap opens the log", async ({ page }) => {
  await openDemo(page, "fresh");
  await page.waitForTimeout(900);
  expect(await page.locator(".dock").isVisible()).toBe(false);
  await page.locator("button.sr").focus();
  await page.keyboard.press("Enter");
  // web-first assertions instead of fixed waits: WebKit in CI needed more than 300 ms for the sheet
  // in phone landscape (one failure on webkit-handy-quer, all other runs green)
  await expect(page.locator(".dock")).toBeVisible({ timeout: 3000 });
  await page.locator(".radio").click();
  await expect(page.locator("#p-log")).toBeVisible({ timeout: 3000 });
});

export type { Box };
