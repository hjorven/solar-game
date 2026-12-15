import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [name, w, h, touch] of [["pc",1440,900,false],["phone",390,844,true]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  const errs = [];
  p.on("console", m => { if (m.type() === "error" || m.type()==="warning") errs.push(m.type()+": "+m.text()); });
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  await p.goto("http://localhost:5180/?debug=1");
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `/tmp/smoke-${name}.png` });
  console.log(name, errs.slice(0,10));
  await p.close();
}
await b.close();
