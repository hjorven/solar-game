// Screenshots of real game states for review: node tools/shots.mjs [baseUrl]
// Needs a running server (npm run build && npx vite preview --port 4181). Writes tests/e2e/screens/ui/.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "tests/e2e/screens/ui");
mkdirSync(out, { recursive: true });
const base = process.argv[2] ?? "http://localhost:4181";
const only = process.argv[3];

const devices = [
  { name: "pc", width: 1440, height: 900 },
  { name: "tablet-quer", width: 1180, height: 820, touch: true },
  { name: "tablet-hoch", width: 820, height: 1180, touch: true },
  { name: "phone", width: 390, height: 844, touch: true },
  { name: "iphone-safari", width: 390, height: 664, touch: true },
  { name: "android-klein", width: 360, height: 640, touch: true },
  { name: "laptop", width: 1280, height: 720 },
  { name: "handy-quer", width: 844, height: 390, touch: true },
];

const states = [
  { name: "start", run: "s.t > 3", tab: "build" },
  { name: "p1", run: "s.gen.cell >= 6 || s.t > 90", tab: "build" },
  { name: "p3", run: "s.phase >= 3", tab: "build" },
  { name: "p5-rings", run: "s.swarms[0].closed >= 6", tab: "swarm" },
  { name: "final", run: "s.finalAct", tab: "swarm" },
  { name: "prestige", run: "s.done", prestige: true },
  { name: "p4", run: "s.phase >= 4", tab: "build" },
  { name: "stars", run: "s.done", tab: "stars" },
  { name: "de-p5", run: "s.swarms[0].closed >= 3", tab: "swarm", settings: { lang: "de" } },
  { name: "paper-p3", run: "s.phase >= 3", tab: "build", settings: { paper: true } },
  { name: "menu", run: "s.phase >= 2", menu: true },
  { name: "welcome", run: "s.phase >= 2", away: 3 * 3600 },
];

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errors = [];
for (const d of devices) {
  if (only && !d.name.startsWith(only)) continue;
  const ctx = await browser.newContext({ viewport: { width: d.width, height: d.height }, deviceScaleFactor: 1, hasTouch: !!d.touch, isMobile: !!d.touch });
  for (const st of states) {
    const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && !/GPU stall|ReadPixels/.test(m.text()) && errors.push(`${d.name}/${st.name}: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`${d.name}/${st.name}: ${e}`));
    await page.goto(base + "/404.html");
    await page.evaluate((st) => {
      localStorage.clear();
      if (st) localStorage.setItem("solarsails.settings.v1", JSON.stringify(st));
    }, st.settings ?? null);
    await page.goto(base + "/?debug=1");
    await page.waitForFunction(() => window.__debug);
    await page.evaluate((c) => {
      const dbg = window.__debug;
      dbg.fastForward(dbg.api.get(), new Function("s", "return " + c));
      dbg.api.afterJump();
      document.getElementById("debug").style.display = "none";
    }, st.run);
    await page.waitForTimeout(1500);
    if (st.away) {
      await page.evaluate(() => window.__solar.save());
      await page.addInitScript((away) => {
        if (sessionStorage.getItem("shifted")) return;
        sessionStorage.setItem("shifted", "1");
        const f = JSON.parse(localStorage.getItem("solarsails.save.v1"));
        f.savedAt -= away * 1000;
        localStorage.setItem("solarsails.save.v1", JSON.stringify(f));
      }, st.away);
      await page.reload();
      await page.waitForTimeout(2500);
    } else if (st.menu) {
      await page.getByRole("button", { name: /^(Menu|Menü)$/ }).click();
    } else if (st.prestige) {
      await page.locator(".goal").first().click();
      await page.waitForTimeout(1800);
    } else if (st.tab === "stars" && d.name === "pc") {
      await page.getByRole("button", { name: "Stars" }).first().click().catch(() => {});
    } else if (st.tab) {
      const tab = page.getByRole("tab", { name: { build: /^(Build|Bauen)$/, swarm: /^(Swarm|Schwarm)$/, stars: /^(Stars|Sterne)$/ }[st.tab] });
      if (await tab.isVisible().catch(() => false)) await tab.click();
    }
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, `${d.name}-${st.name}.png`) });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
