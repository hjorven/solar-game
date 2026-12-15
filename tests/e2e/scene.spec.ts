// Team C acceptance (team-c.md "Abnahme C" point 2) on render-test.html: size of satellite and Earth,
// ink on Earth, fallback per phase with tap, shader error, lost context, hidden tab, keepFit.
import { expect, test, type Page } from "@playwright/test";

const FIELD = "sw=375&sh=391&inset=34,28,0,0";

async function open(page: Page, qs: string): Promise<void> {
  await page.goto(`/render-test.html?ui=0&t=42&max=5&${qs}`);
  await page.waitForFunction(() => (window as any).__ready === true, null, { timeout: 30_000 });
  await page.waitForTimeout(200);
}

const mode = (page: Page) => page.evaluate(() => (window as any).__scene.mode as string);

/** WebGL2 available in this browser? WebKit on Linux (and possibly headless Firefox) has none: there the
 *  WebGL checks are skipped, the fallback checks stay (plan 5.4 point 2, integration step 2 point 10) */
async function needGl(page: Page, browserName: string): Promise<void> {
  if (browserName === "chromium") return; // SwiftShader: WebGL2 is required here
  await page.goto("/render-test.html?ui=0&gl=0");
  const gl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  test.skip(!gl, `${browserName} has no WebGL2 here: fallback allowed`);
}

test.describe("scene (team C)", () => {
  // render-test.html is a dev page (not in dist): served by the vite dev server (second webServer)
  test.use({ viewport: { width: 375, height: 553 }, deviceScaleFactor: 2, hasTouch: true, baseURL: "http://localhost:4181" });
  // device independent: one run per browser
  test.beforeEach(({}, info) => {
    test.skip(!info.project.name.endsWith("-iphone"), "fixed viewport, runs once per browser");
  });

  test("1: phase 1 open: satellite >= 150 px wide, Earth >= 25 % of the field", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await open(page, `phase=1&open=1&cells=12&${FIELD}`);
    expect(await mode(page)).toBe("webgl");
    const f = await page.evaluate(() => (window as any).__scene.focusRect());
    expect(f.w).toBeGreaterThanOrEqual(150);
    // centre of the satellite inside the field
    expect(f.x + f.w / 2).toBeGreaterThan(0);
    expect(f.x + f.w / 2).toBeLessThan(347);
    expect(f.y + f.h / 2).toBeGreaterThan(34);
    const e = await page.evaluate(() => (window as any).__renderDebug.measureEarth());
    expect(e.fieldShare).toBeGreaterThanOrEqual(0.25);
  });

  test("2: phase 1 folded, lights 0: ink >= 15 % of the Earth pixels (screenshot)", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await open(page, `phase=1&open=0&cells=0&wings=0&smallsats=0&lights=0&chrome=0&${FIELD}`);
    const e = await page.evaluate(() => (window as any).__renderDebug.measureEarth());
    expect(e.inkShare).toBeGreaterThanOrEqual(0.15);
    const png = (await page.screenshot()).toString("base64");
    const share = await page.evaluate(
      async ({ png, e }) => {
        const img = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const x = c.getContext("2d")!;
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        const k = c.width / innerWidth;
        let all = 0, ink = 0;
        for (let y = Math.ceil(e.field.y * k); y < (e.field.y + e.field.h) * k; y++)
          for (let px = Math.ceil(e.field.x * k); px < (e.field.x + e.field.w) * k; px++) {
            const dx = px / k - e.cx, dy = y / k - e.cy;
            if (dx * dx + dy * dy > e.r * e.r) continue;
            all++;
            const i = (y * c.width + px) * 4;
            if (d[i] + d[i + 1] + d[i + 2] > 600) ink++; // ink #efe8d6-ish, ground is dark
          }
        return all ? ink / all : 0;
      },
      { png, e },
    );
    expect(share).toBeGreaterThanOrEqual(0.15);
  });

  for (const phase of [1, 2, 3, 4, 5]) {
    test(`3: ?gl=0 phase ${phase}: fallback picture, a tap calls onTap`, async ({ page }) => {
      await open(page, `gl=0&phase=${phase}&open=${phase === 1 ? 0 : 1}&wings=0&cells=0&${FIELD}`);
      expect(await mode(page)).toBe("fallback");
      const info = await page.evaluate(() => (window as any).__scene.techInfo());
      expect(info.reason).toBe("forced");
      if (phase === 1) {
        const e = await page.evaluate(() => (window as any).__renderDebug.measureEarth());
        expect(e.fieldShare).toBeGreaterThan(0.2);
        expect(e.inkShare).toBeGreaterThan(0.15);
        const f = await page.evaluate(() => (window as any).__scene.focusRect());
        expect(f.w).toBeGreaterThan(100);
      }
      await page.mouse.click(150, 200);
      await expect.poll(() => page.evaluate(() => (window as any).__taps.length)).toBe(1);
    });
  }

  test("4: ?glfail=shader: fallback within 3 s, reason shader", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await page.goto(`/render-test.html?ui=0&t=42&phase=1&glfail=shader&${FIELD}`);
    const t0 = Date.now();
    await page.waitForFunction(() => (window as any).__scene?.mode === "fallback", null, { timeout: 3000 });
    expect(Date.now() - t0).toBeLessThan(3000);
    const info = await page.evaluate(() => (window as any).__scene.techInfo());
    expect(info.reason).toBe("shader");
    expect(info.shaderLog).toBeTruthy();
  });

  test("5: lost context: fallback within 3 s, restored: webgl again, same handle", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await open(page, `phase=1&${FIELD}`);
    await page.evaluate(() => {
      const w = window as any;
      w.__before = w.__scene;
      const gl = (document.querySelector("canvas[data-scene=webgl]") as HTMLCanvasElement).getContext("webgl2")!;
      w.__lose = gl.getExtension("WEBGL_lose_context");
      w.__lose.loseContext();
    });
    await page.waitForFunction(() => (window as any).__scene.mode === "fallback", null, { timeout: 3000 });
    expect((await page.evaluate(() => (window as any).__scene.techInfo())).reason).toBe("lost");
    await page.waitForTimeout(500);
    await page.evaluate(() => (window as any).__lose.restoreContext());
    await page.waitForFunction(() => (window as any).__scene.mode === "webgl", null, { timeout: 5000 });
    expect(await page.evaluate(() => (window as any).__before === (window as any).__scene)).toBe(true);
  });

  test("6: hidden tab for 5 s, then visible: webgl", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await page.addInitScript(() => {
      const w = window as any;
      w.__hidden = true;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => w.__hidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.__hidden ? "hidden" : "visible") });
    });
    await page.goto(`/render-test.html?ui=0&phase=1&${FIELD}`);
    await page.waitForTimeout(5000);
    expect(await page.evaluate(() => (window as any).__renderDebug.rendered)).toBe(0);
    await page.evaluate(() => {
      (window as any).__hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForFunction(() => (window as any).__renderDebug.rendered > 3, null, { timeout: 5000 });
    await page.waitForTimeout(9000); // past the 8 s limit: still no timeout fallback
    expect(await mode(page)).toBe("webgl");
    expect((await page.evaluate(() => (window as any).__modes.length))).toBe(0);
  });

  test("7: keepFit with a 260 px sheet: same size, centre in the visible rest", async ({ page, browserName }) => {
    await needGl(page, browserName);
    await open(page, `phase=1&open=1&${FIELD}`);
    const a = await page.evaluate(() => (window as any).__scene.focusRect());
    await page.evaluate(() => (window as any).__scene.setSafeArea({ top: 34, right: 28, bottom: 260, left: 0 }, { keepFit: true }));
    await page.waitForTimeout(400);
    const b = await page.evaluate(() => (window as any).__scene.focusRect());
    expect(Math.abs(b.w - a.w)).toBeLessThanOrEqual(2);
    const cy = b.y + b.h / 2;
    expect(cy).toBeGreaterThan(34);
    expect(cy).toBeLessThan(391 - 260);
  });
});
