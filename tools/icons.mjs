// Renders PNG icons and the share image from public/favicon.svg with Playwright.
// Usage: node tools/icons.mjs   (writes into public/)
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const svg = readFileSync(join(pub, "favicon.svg"), "utf8");
const svgUrl = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
const font = (f) => "data:font/woff2;base64," + readFileSync(join(pub, "fonts", f)).toString("base64");

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function icon(size, file, pad = 0, round = true) {
  await page.setViewportSize({ width: size, height: size });
  const inner = size - pad * 2;
  await page.setContent(`<style>html,body{margin:0;background:#1b180d}img{display:block;margin:${pad}px;width:${inner}px;height:${inner}px}</style><img src="${svgUrl}">`);
  if (!round) await page.addStyleTag({ content: "img{clip-path:inset(0)}" });
  await page.waitForTimeout(50);
  writeFileSync(join(pub, file), await page.screenshot({ type: "png" }));
}

mkdirSync(join(pub, "icons"), { recursive: true });
await icon(192, "icons/icon-192.png");
await icon(512, "icons/icon-512.png");
await icon(512, "icons/icon-maskable-512.png", 76); // inside the 80 % safe zone
await icon(180, "apple-touch-icon.png", 14);

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>
@font-face{font-family:S;src:url(${font("instrument-serif-latin-400-normal.woff2")})}
@font-face{font-family:SI;src:url(${font("instrument-serif-latin-400-italic.woff2")})}
@font-face{font-family:M;src:url(${font("ibm-plex-mono-latin-400-normal.woff2")})}
html,body{margin:0;width:1200px;height:630px;background:#1b180d;color:#f1ebda;overflow:hidden}
.sun{position:absolute;right:-120px;top:-60px;width:760px;height:760px;border-radius:50%;
 background:repeating-conic-gradient(#f2b200 0 25%,transparent 0 50%) 0 0/6px 6px;
 -webkit-mask:radial-gradient(circle,#000 38%,rgba(0,0,0,.65) 52%,transparent 70%)}
.core{position:absolute;right:130px;top:190px;width:260px;height:260px;border-radius:50%;background:#f2b200}
.ring{position:absolute;right:-20px;top:270px;width:760px;height:100px;border:3px solid #f1ebda;border-radius:50%;transform:rotate(-14deg)}
h1{position:absolute;left:112px;top:160px;margin:0;font:400 124px/1 S}
h1 i{font-family:SI;color:#f2b200}
p{position:absolute;left:116px;top:330px;margin:0;font:22px/1.5 M;letter-spacing:.06em;color:#d8cfb9;max-width:560px}
.cap{position:absolute;left:76px;bottom:64px;font:15px M;letter-spacing:.3em;text-transform:uppercase;color:#a79f8e}
.plate{position:absolute;left:72px;top:120px;width:600px;height:340px;background:#1b180d;border:1px solid #f2b200;box-shadow:8px 8px 0 #f2b200}
</style><div class="sun"></div><div class="ring"></div><div class="core"></div><div class="plate"></div>
<h1>Solar <i>Sails</i></h1><p>Start with one watt.<br>End by wrapping a star.</p><div class="cap">An idle game in 1-bit dither</div>`);
await page.waitForTimeout(300);
writeFileSync(join(pub, "og.png"), await page.screenshot({ type: "png" }));
await browser.close();
console.log("icons written");
