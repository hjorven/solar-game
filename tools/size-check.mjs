// Bundle size limit (plan 5.4, finding T25). Run after `npm run build`:
//   node tools/size-check.mjs            -> fails if gzip(JS + CSS loaded at start) >= 250 KB
// Chunks that are only loaded on demand (debug panel, ?debug=...) are left out: they are not referenced
// by a <script>/<link> in dist/index.html. Limit can be changed with SIZE_LIMIT_KB.
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const limitKB = Number(process.env.SIZE_LIMIT_KB ?? 250);
if (!existsSync(join(dist, "index.html"))) {
  console.error("size-check: dist/index.html missing, run npm run build first");
  process.exit(2);
}
const html = readFileSync(join(dist, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
// modulepreload links count too (they are fetched at start)
const files = [...new Set(refs)];
if (!files.length) {
  console.error("size-check: no assets referenced in dist/index.html");
  process.exit(2);
}
let total = 0;
for (const f of files) {
  const gz = gzipSync(readFileSync(join(dist, f)), { level: 9 }).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} KB  ${f}`);
}
const htmlGz = gzipSync(Buffer.from(html), { level: 9 }).length;
total += htmlGz;
console.log(`${(htmlGz / 1024).toFixed(1).padStart(7)} KB  index.html`);
console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  total gzip (limit ${limitKB} KB)`);
if (total >= limitKB * 1024) {
  console.error(`size-check: over the limit by ${((total - limitKB * 1024) / 1024).toFixed(1)} KB`);
  process.exit(1);
}
