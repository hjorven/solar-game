// Plays star 1 to prestige through the real UI with time warp: node tools/playthrough.mjs [base] [pc|phone]
// Clicks affordable buttons in the page, catches flares, checks overlaps, writes screenshots to tests/e2e/screens/play/.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://localhost:4181";
const dev = process.argv[3] ?? "pc";
const out = join(root, "tests/e2e/screens/play");
mkdirSync(out, { recursive: true });
const vp = dev === "phone" ? { width: 390, height: 844 } : { width: 1440, height: 900 };

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: vp, hasTouch: dev === "phone", isMobile: dev === "phone" });
const errors = [];
page.on("console", (m) => m.type() === "error" && !/GPU stall|ReadPixels/.test(m.text()) && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base + "/404.html");
await page.evaluate(() => localStorage.clear());
await page.goto(base + "/?debug=1");
await page.waitForFunction(() => window.__debug);
await page.evaluate(() => {
  document.getElementById("debug").style.display = "none";
  window.__solar.setSpeed(60);
  // a simple player inside the page: clicks what the UI offers
  setInterval(() => {
    const q = (sel) => [...document.querySelectorAll(sel)];
    for (const tab of q('[role="tab"]')) {
      // cycle tabs on phone so every panel gets used
      if (Math.random() < 0.05) tab.click();
    }
    q(".flare-chip").forEach((b) => b.click());
    for (const b of q("#p-build .buy:not(.off), #p-projects .buy:not(.off)").reverse()) b.click();
    const s = window.__solar.state;
    if (s.phase <= 2) for (let i = 0; i < 3; i++) document.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " " }));
  }, 120);
}, null);

const issues = new Set();
const t0 = Date.now();
let shot = 0;
let lastPhase = 0;
let lastRing = -1;
while (Date.now() - t0 < 8 * 60_000) {
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const s = window.__solar.state;
    const res = [];
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.closest("[hidden]") ? r : null;
    };
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    for (const row of document.querySelectorAll(".row")) {
      const a = row.querySelector(".info"), b = row.querySelector(".buy");
      const ra = a && vis(a), rb = b && vis(b);
      if (ra && rb && hit(ra, rb)) res.push("row overlap: " + row.textContent.slice(0, 30));
    }
    const stats = [...document.querySelectorAll(".hud .stat")].map(vis).filter(Boolean);
    for (let i = 0; i < stats.length; i++) for (let j = i + 1; j < stats.length; j++) if (hit(stats[i], stats[j])) res.push("hud overlap " + i + "/" + j);
    for (const el of document.querySelectorAll("#app *")) {
      if (el.children.length) continue;
      const r = vis(el);
      if (!r) continue;
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== "visible") res.push("clipped: " + el.className + " " + el.textContent.slice(0, 30));
      if (/undefined|NaN|\{[a-z]+\}|\b[a-z]+\.[a-z]+[A-Z]?[a-z]*\b(?= |$)/.test(el.textContent) && /undefined|NaN|\{|[a-z]\.[a-z]/.test(el.textContent) && !/\d\.\d|e\.g\./.test(el.textContent))
        res.push("text: " + el.textContent.slice(0, 60));
    }
    return { t: s.t, phase: s.phase, ring: s.swarms[0]?.closed ?? 0, done: s.done, final: s.finalAct, res };
  });
  info.res.forEach((r) => issues.add(r));
  if (info.phase !== lastPhase || (info.ring !== lastRing && info.ring % 4 === 0) || info.final) {
    lastPhase = info.phase;
    lastRing = info.ring;
    await page.screenshot({ path: join(out, `${dev}-${String(++shot).padStart(2, "0")}-p${info.phase}-r${info.ring}.png`) });
  }
  console.log(`real ${Math.round((Date.now() - t0) / 1000)} s · game ${Math.round(info.t)} s · phase ${info.phase} · ring ${info.ring}${info.final ? " · final" : ""}${info.done ? " · done" : ""}`);
  if (info.done) break;
}
await page.waitForTimeout(6000); // starWrapped -> silence -> prestige modal
await page.screenshot({ path: join(out, `${dev}-${String(++shot).padStart(2, "0")}-wrapped.png`) });
const go = page.locator(".modal button.primary").last();
if (!(await go.isVisible().catch(() => false))) await page.locator(".goal").first().click();
await page.waitForTimeout(1800);
await page.screenshot({ path: join(out, `${dev}-${String(++shot).padStart(2, "0")}-prestige.png`) });
await go.click().catch((e) => issues.add("prestige click: " + e.message.split("\n")[0]));
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, `${dev}-${String(++shot).padStart(2, "0")}-star2.png`) });
const star = await page.evaluate(() => window.__solar.state.star.n);
console.log("now at star", star);
console.log("issues:", [...issues].join("\n  ") || "none");
console.log("errors:", errors.join("\n  ") || "none");
await browser.close();
