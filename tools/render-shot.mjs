// Screenshots of all boards and star looks for PC, tablet and phone (Playwright, Chromium).
// Usage: node tools/render-shot.mjs [baseUrl] [filter]
//   baseUrl default http://localhost:5174 ; filter = substring of shot names to limit the run.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "tests/e2e/screens/render");
mkdirSync(out, { recursive: true });
const base = process.argv[2] ?? "http://localhost:5174";
const filter = process.argv[3] ?? "";

const devices = [
  { name: "pc", width: 1440, height: 900, dpr: 1 },
  { name: "tablet", width: 1180, height: 820, dpr: 2 },
  { name: "phone", width: 390, height: 844, dpr: 3 },
];

const shots = [
  ["p1", "phase=1&max=1&cells=34&wings=2&smallsats=5"],
  ["p1-full", "phase=1&max=1&cells=60&wings=4&smallsats=12&flare=1&advance=1"],
  ["p2", "phase=2&max=2&modules=14&mirrors=6"],
  ["p3", "phase=3&max=3&rovers=22&drivers=4&plants=9&massRate=40"],
  ["p4", "phase=4&max=4&foundries=14&tugs=18&sailArea=5e6"],
  ["p5-s1", "phase=5&star=1&closed=6&fill=0.4&used=0.09"],
  ["p5-s1-flare", "phase=5&star=1&closed=6&fill=0.4&used=0.09&flare=1&advance=1"],
  ["p5-s1-final", "phase=5&star=1&closed=11&fill=0&final=1&coverage=0.55&used=0.19"],
  ["p5-s1-done", "phase=5&star=1&closed=11&final=1&coverage=1&done=1&used=0.2"],
  ["p5-s1-paper", "phase=5&star=1&closed=4&fill=0.7&paper=1"],
  ["p5-s1-screen", "phase=5&star=1&closed=6&fill=0.4&anchor=0"],
  ["p5-s2", "phase=5&star=2&closed=5&fill=0.3&flare=1&advance=1"],
  ["p5-s3", "phase=5&star=3&closed=7&fill=0.5&used=0.35"],
  ["p5-s4", "phase=5&star=4&closed=6&fill=0.5"],
  ["p5-s5", "phase=5&star=5&closed=8&fill=0.2"],
  ["p5-s6", "phase=5&star=6&closed=3&fill=0.8"],
  ["p5-s7", "phase=5&star=7&closed=9&fill=0.6&used=0.3"],
];

const launchArgs = [[], ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]];

async function launch() {
  for (const args of launchArgs) {
    const b = await chromium.launch({ args });
    const p = await b.newPage();
    const ok = await p.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    await p.close();
    if (ok) return b;
    await b.close();
  }
  throw new Error("no WebGL2 in headless Chromium");
}

const browser = await launch();
const timing = [];
for (const d of devices) {
  const ctx = await browser.newContext({ viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.dpr, hasTouch: d.name !== "pc" });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[${d.name}] ${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => console.log(`[${d.name}] pageerror: ${e.message}`));
  for (const [name, qs] of shots) {
    const file = `${d.name}-${name}.png`;
    if (filter && !file.includes(filter)) continue;
    await page.goto(`${base}/render-test.html?ui=0&t=42&${qs}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
    await page.waitForTimeout(qs.includes("advance") ? 1600 : 150);
    await page.screenshot({ path: join(out, file) });
    const ms = await page.evaluate(() => window.__renderDebug.renderMs);
    timing.push(`${file}: ${ms.toFixed(2)} ms`);
  }
  // camera ride: drag in steps, frames for flicker inspection
  if (!filter || "ride".includes(filter) || filter === d.name) {
    await page.goto(`${base}/render-test.html?ui=0&phase=5&star=1&closed=6&fill=0.4&t=42`);
    await page.waitForFunction(() => window.__ready === true);
    const cx = d.width / 2, cy = d.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(cx + (i + 1) * 9, cy + (i + 1) * 2, { steps: 3 });
      await page.waitForTimeout(80);
      await page.screenshot({ path: join(out, `${d.name}-ride-${i}.png`) });
    }
    await page.mouse.up();
  }
  await ctx.close();
}
await browser.close();
console.log(timing.join("\n"));
