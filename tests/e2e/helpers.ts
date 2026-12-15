import { expect, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";

export type S = Record<string, any>;

/** device part of the project name ("chromium-iphone" -> "iphone") */
export const dev = (info: TestInfo) => info.project.name.replace(/^(chromium|firefox|webkit)-/, "");
/** browser part of the project name */
export const browserOf = (info: TestInfo) => info.project.name.split("-")[0];

/** console errors that are driver noise, not game errors */
export const realErrors = (e: string[]) => e.filter((x) => !/GPU stall|ReadPixels|WebGL: INVALID|swiftshader|GL Driver|Error creating WebGL context|WebGL context could not be created/i.test(x));

function collect(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

async function ready(page: Page) {
  await page.waitForFunction(() => (window as any).__solar?.state && document.querySelector(".hud") && (window as any).__solar.story);
  await page.waitForTimeout(300);
}

/** fresh game, console errors collected into the returned list */
export async function open(page: Page, query = ""): Promise<string[]> {
  const errors = collect(page);
  await page.goto("/" + query);
  await ready(page);
  return errors;
}

export const FIXTURES = ["p1", "flare", "p2", "p3order", "p4", "p5ring3", "final", "wrap"] as const;
export type Fixture = (typeof FIXTURES)[number];

/** the save text of a fixture (tests/fixtures/<name>.json, made by tests/fixtures/fixtures.test.ts) */
export function fixtureText(name: Fixture): string {
  return readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), "utf8").trim();
}

/** start from a fixture save (saved "just now", so no absence is computed). Extra localStorage entries optional */
export async function openFixture(page: Page, name: Fixture, query = "", opts: { awayS?: number; settings?: Record<string, unknown> } = {}): Promise<string[]> {
  const errors = collect(page);
  const txt = fixtureText(name);
  await page.addInitScript(
    ({ txt, awayS, settings }) => {
      if (sessionStorage.getItem("fixture.done")) return;
      sessionStorage.setItem("fixture.done", "1");
      const f = JSON.parse(txt);
      f.savedAt = Date.now() - awayS * 1000;
      localStorage.setItem("solarsails.save.v1", JSON.stringify(f));
      if (settings) localStorage.setItem("solarsails.settings.v1", JSON.stringify(settings));
    },
    { txt, awayS: opts.awayS ?? 0, settings: opts.settings ?? null },
  );
  await page.goto("/" + query);
  await ready(page);
  return errors;
}

export const state = (page: Page) => page.evaluate(() => (window as any).__solar.state as S);
export const story = (page: Page) => page.evaluate(() => (window as any).__solar.story as S);

/** an empty spot of the visible scene (below the radio line, left of the scale) */
export async function tapScene(page: Page, n = 1) {
  const box = (await page.locator(".scene-area").boundingBox())!;
  const x = box.x + box.width * 0.45;
  const y = box.y + box.height * 0.45;
  for (let i = 0; i < n; i++) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(60);
  }
}

/** fresh game: wait for the first radio line, tap the panel open, the clock runs */
export async function unfold(page: Page) {
  await expect(page.locator(".radio").first()).toContainText("KIRUNA", { timeout: 5000 });
  await tapScene(page, 1);
  await expect.poll(async () => (await story(page))?.clockRunning, { timeout: 5000 }).toBe(true);
}

/** open the "More" sheet (phones) or make sure the list tab is shown (tablet, PC) */
export async function openMore(page: Page, tab?: "build" | "projects" | "swarm" | "stars") {
  const more = page.locator(".dock .more-btn");
  // phones: the sheet element is hidden while closed; tablet and PC show the list beside the scene anyway
  const open = await page.evaluate(() => {
    const sh = document.querySelector<HTMLElement>(".sheet");
    return !!sh && !sh.hidden;
  });
  if (!open && (await more.isVisible().catch(() => false))) await more.click();
  await page.waitForTimeout(250);
  if (tab) {
    const label = { build: /^(Build|Bauen)$/, projects: /^(Projects|Projekte)$/, swarm: /^(Swarm|Schwarm)$/, stars: /^(Stars|Sterne)$/ }[tab];
    const t = page.getByRole("tab", { name: label });
    if (await t.isVisible().catch(() => false)) await t.click();
    await page.waitForTimeout(150);
  }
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
