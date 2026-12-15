// Screenshots of the scene per device and state (team C, plan 7.5) plus the star looks.
// Usage: node tools/render-shot.mjs [baseUrl] [filter] [outDir]
//   baseUrl default http://localhost:5174 ; filter = substring of file names ; outDir default tests/e2e/screens/render
// Each device is shot at its scene size (plan 3.1 to 3.3) with the fixed margins: radio line 34 on top,
// scale 28 (40 from tablet) on the right. The covered margins are drawn like the game (ground + rule).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://localhost:5174";
const filter = process.argv[3] ?? "";
const out = process.argv[4] ?? join(root, "tests/e2e/screens/render");
mkdirSync(out, { recursive: true });

// name, scene width x height (CSS px), DPR, right margin
const devices = [
  { name: "375x553", width: 375, height: 391, dpr: 2, right: 28 },
  { name: "390x664", width: 390, height: 502, dpr: 3, right: 28 },
  { name: "360x640", width: 360, height: 478, dpr: 3, right: 28 },
  { name: "412x780", width: 412, height: 618, dpr: 2.625, right: 28 },
  { name: "844x390", width: 450, height: 390, dpr: 3, right: 28 },
  { name: "1440x900", width: 1040, height: 900, dpr: 1, right: 40 },
  { name: "scene390x420", width: 390, height: 420, dpr: 3, right: 28 },
  { name: "scene375x300", width: 375, height: 300, dpr: 3, right: 28 },
];

const states = [
  ["p1-zu", "phase=1&max=1&open=0&cells=0&wings=0&smallsats=0&lights=0"],
  ["p1-offen", "phase=1&max=1&open=1&cells=3&wings=0&smallsats=0&lights=0.06&beam=1&ghost=station&ghostFill=0.35"],
  ["p1-voll", "phase=1&max=1&open=1&cells=60&wings=4&smallsats=8&lights=0.23&beam=1&ghost=station&ghostFill=0.8&hl=ghost"],
  ["p1-fackel", "phase=1&max=1&open=1&cells=40&wings=1&smallsats=1&lights=0.15&beam=1&flare=1&hl=flare&advance=1"],
  ["p2", "phase=2&max=2&modules=8&mirrors=3&smallsats=6&cells=60&lights=0.3&ghost=moon&ghostFill=0.3"],
  ["p3", "phase=3&max=3&rovers=14&drivers=4&plants=6&massRate=40&lights=0.45&ghost=belt&ghostFill=0.2"],
  ["p4", "phase=4&max=4&foundries=14&tugs=18&sailArea=5e6&lights=0.6"],
  ["p5-ring3", "phase=5&max=5&star=1&closed=3&fill=0.4&used=0.05&lights=0.7"],
  ["p5-luecke", "phase=5&max=5&star=1&closed=11&fill=0&final=1&coverage=0.7&used=0.19&lights=0.95"],
  ["schluss", "phase=5&max=5&star=1&closed=11&final=1&coverage=1&done=1&used=0.2&lights=1"],
  ["abspann", "phase=5&max=5&star=7&closed=11&done=1&credits=19&lights=1"],
  ["rueckfall-p1", "phase=1&max=1&open=0&cells=0&wings=0&smallsats=0&lights=0&gl=0"],
  ["rueckfall-p3", "phase=3&max=3&rovers=14&drivers=4&plants=6&lights=0.45&gl=0"],
  ["rueckfall-p5", "phase=5&max=5&closed=6&fill=0.4&lights=0.7&gl=0"],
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
  const ctx = await browser.newContext({ viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.dpr, hasTouch: d.dpr > 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.log(`[${d.name}] ${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => console.log(`[${d.name}] pageerror: ${e.message}`));
  for (const [name, qs] of states) {
    const file = `c-${d.name}-${name}.png`;
    if (filter && !file.includes(filter)) continue;
    await page.goto(`${base}/render-test.html?ui=0&t=42&inset=34,${d.right},0,0&${qs}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    await page.waitForTimeout(qs.includes("advance") ? 1600 : 300);
    await page.screenshot({ path: join(out, file) });
    const info = await page.evaluate(() => ({ ms: window.__renderDebug.renderMs, f: window.__scene.focusRect(), e: window.__renderDebug.measureEarth(), m: window.__scene.mode }));
    timing.push(`${file}: ${info.m} ${info.ms.toFixed(2)} ms focus ${info.f ? Math.round(info.f.w) + "x" + Math.round(info.f.h) : "-"} earth ${info.e ? (info.e.fieldShare * 100).toFixed(0) + "% field, ink " + (info.e.inkShare * 100).toFixed(0) + "%" : "-"}`);
  }
  // sheet open (keepFit): phase 1 and 2
  for (const [name, qs] of [["p1-blatt", "phase=1&max=1&open=1&cells=12&lights=0.1&beam=1"], ["p2-blatt", "phase=2&max=2&modules=8&mirrors=3&lights=0.3"]]) {
    const file = `c-${d.name}-${name}.png`;
    if (filter && !file.includes(filter)) continue;
    const sheet = Math.round(d.height * 0.5);
    await page.goto(`${base}/render-test.html?ui=0&t=42&inset=34,${d.right},0,0&keepfit=${sheet}&${qs}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, file) });
  }
  await ctx.close();
}
await browser.close();
console.log(timing.join("\n"));
