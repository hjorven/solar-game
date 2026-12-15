// Plan 1.4: every line in EN and DE, unique ids, wrap simulation with the longest speaker tag, name test, order titles.
import { describe, expect, it } from "vitest";
import en from "../i18n/en.json";
import de from "../i18n/de.json";
import { BACK, CORE_HINTS_SHOWN, CREDITS, LINES, NAMED } from "./lines.ts";
import { ORDERS } from "./orders.ts";
import { tagFor, voiceOnStar } from "./tags.ts";
import type { Lang, StoryLine } from "./types.ts";

const DICT: Record<Lang, Record<string, string>> = { en, de };
const LANGS: Lang[] = ["en", "de"];

/** word wrap at `w` characters, like the radio line (plan 1.2 rule 1) */
export function wrap(s: string, w = 43): string[] {
  const out: string[] = [];
  let l = "";
  for (const x of s.split(/\s+/).filter(Boolean)) {
    if (!l) l = x;
    else if (l.length + 1 + x.length <= w) l += " " + x;
    else {
      out.push(l);
      l = x;
    }
  }
  if (l) out.push(l);
  return out;
}

/** all tags a line can carry (longest forms: 4-digit year, 2-digit age) */
function tagsOf(l: StoryLine, lang: Lang): string[] {
  if (l.voice === "log") return [""];
  const stars = l.star !== undefined ? [l.star] : [0, 1, 2, 3, 4, 5, 6, 7];
  return stars.map((n) => tagFor(voiceOnStar(l.voice, n), { star: n, year: 2104, withYear: true }, lang));
}

function fits(tag: string, text: string): boolean {
  return wrap(`${tag} ${text}`.trim()).length <= 2;
}

describe("story lines", () => {
  it("every line has EN and DE, no empty texts, unique ids", () => {
    const ids = [...LINES.map((l) => l.id), ...CREDITS.map((c) => c.id), ...ORDERS.map((o) => o.id), BACK.id];
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of [...LINES, ...CREDITS, ...ORDERS]) {
      expect(l.en.trim(), l.id).not.toBe("");
      expect(l.de.trim(), l.id).not.toBe("");
    }
    for (const h of CORE_HINTS_SHOWN) for (const lang of LANGS) expect(DICT[lang][`hint.${h}`], h).toBeTruthy();
  });

  it("after-triggers point to existing lines", () => {
    const ids = new Set(LINES.map((l) => l.id));
    for (const l of LINES) if (l.trigger.kind === "after") expect(ids.has(l.trigger.line), l.id).toBe(true);
  });

  it("counts match the plan (115 live incl. back, 8 log entries, 8 orders, 5 credits)", () => {
    const thanks = LINES.filter((l) => l.trigger.kind === "order");
    const log = LINES.filter((l) => l.voice === "log");
    const live = LINES.length - thanks.length - log.length + 1; // + back
    expect(log.length).toBe(8);
    expect(thanks.length).toBe(8);
    expect(ORDERS.length).toBe(8);
    expect(CREDITS.length).toBe(5);
    expect(live).toBe(115);
  });

  it("tag + text wrap into 2 lines of 43 characters (EN and DE, longest tag)", () => {
    const bad: string[] = [];
    for (const lang of LANGS) {
      for (const l of LINES) for (const tag of tagsOf(l, lang)) if (!fits(tag, l[lang])) bad.push(`${l.id} ${lang}: ${tag} ${l[lang]}`);
      for (const c of CREDITS) if (!fits("MIKA · 2104", c[lang])) bad.push(`${c.id} ${lang}`);
      for (const h of CORE_HINTS_SHOWN) if (!fits("SYS", DICT[lang][`hint.${h}`])) bad.push(`hint.${h} ${lang}`);
      // back with the longest time, count and short name (Team B: short names at most 10 characters)
      const names = Object.keys(DICT[lang])
        .filter((k) => /^b\.[a-z]+$/.test(k))
        .map((k) => DICT[lang][`${k}.short`] ?? DICT[lang][k].slice(0, 10));
      const longest = names.reduce((a, b) => (b.length > a.length ? b : a), "");
      const text = `${(lang === "de" ? BACK.de : BACK.en).replace("{time}", "23 h 59 min")} ${(lang === "de" ? BACK.de2 : BACK.en2).replace("{n}", "1000").replace("{thing}", longest)}`;
      for (const v of ["ground", "ines", "mika", "archive"] as const)
        for (const n of [1, 2, 5, 7]) {
          const tag = tagFor(v, { star: n, year: 2104, withYear: true }, lang);
          if (!fits(tag, text)) bad.push(`back ${lang} ${tag}`);
        }
    }
    expect(bad).toEqual([]);
  });

  it("names of buildings and upgrades match src/i18n (NAMED)", () => {
    const bad: string[] = [];
    for (const [id, refs] of Object.entries(NAMED)) {
      const l = LINES.find((x) => x.id === id);
      expect(l, id).toBeTruthy();
      for (const lang of LANGS)
        for (const r of refs) {
          const name = DICT[lang][`b.${r}`] ?? DICT[lang][`u.${r}`];
          expect(name, `${r} in i18n`).toBeTruthy();
          if (!l![lang].toLowerCase().includes(name.toLowerCase())) bad.push(`${id} ${lang}: "${name}" not in "${l![lang]}"`);
        }
    }
    expect(bad).toEqual([]);
  });

  it("order titles at most 24 characters", () => {
    for (const o of ORDERS) {
      expect(o.en.length, o.id).toBeLessThanOrEqual(24);
      expect(o.de.length, o.id).toBeLessThanOrEqual(24);
    }
  });
});
