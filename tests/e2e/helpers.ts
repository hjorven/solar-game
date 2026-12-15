import { expect, type Page } from "@playwright/test";

export type S = Record<string, any>;

/** fresh game, console errors collected into the returned list */
export async function open(page: Page, query = ""): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/" + query);
  await page.waitForFunction(() => (window as any).__solar?.state && document.querySelector(".hud"));
  await page.waitForTimeout(300);
  return errors;
}

export const state = (page: Page) => page.evaluate(() => (window as any).__solar.state as S);

export async function tapScene(page: Page, n = 1) {
  // an empty spot of the visible scene: between the top and the goal plaque / sheet
  const box = (await page.locator(".scene-area").boundingBox())!;
  const x = box.x + box.width * 0.5;
  const y = box.y + box.height * 0.3;
  for (let i = 0; i < n; i++) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(60);
  }
}

/** makes sure the build list is visible (tab layouts) */
export async function showTab(page: Page, name: "build" | "projects" | "swarm" | "stars") {
  const label = { build: /^(Build|Bauen)$/, projects: /^(Projects|Projekte)$/, swarm: /^(Swarm|Schwarm)$/, stars: /^(Stars|Sterne)$/ }[name];
  const tab = page.getByRole("tab", { name: label });
  if (await tab.isVisible().catch(() => false)) await tab.click();
}

/** debug: play with the test player until cond (string body over s) */
export async function forward(page: Page, cond: string) {
  await page.waitForFunction(() => (window as any).__debug);
  await page.evaluate((c) => {
    const d = (window as any).__debug;
    d.fastForward(d.api.get(), new Function("s", "return " + c) as never);
    d.api.afterJump();
    document.getElementById("debug")!.style.display = "none";
  }, cond);
  await page.waitForTimeout(400);
}

export async function noOverflow(page: Page) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  expect(o.sw, "horizontal overflow").toBeLessThanOrEqual(o.w);
}
