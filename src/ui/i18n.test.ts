import { describe, expect, it } from "vitest";
import en from "../i18n/en.json";
import de from "../i18n/de.json";
import { BUILDINGS } from "../core/index.ts";

const dicts: Record<string, Record<string, string>> = { en, de };

describe("short building names b.<id>.short (plan 3.1, T6, S1)", () => {
  it("covers all 12 buildings", () => expect(BUILDINGS.length).toBe(12));
  for (const [lang, d] of Object.entries(dicts))
    for (const b of BUILDINGS)
      it(`${lang} ${b.id}: present, at most 10 characters`, () => {
        const s = d[`b.${b.id}.short`];
        expect(s, `b.${b.id}.short`).toBeTruthy();
        expect([...s].length).toBeLessThanOrEqual(10);
      });
});

describe("UI keys", () => {
  it("EN and DE have the same keys", () => {
    const a = Object.keys(en).sort();
    const b = Object.keys(de).sort();
    expect(b.filter((k) => !a.includes(k))).toEqual([]);
    expect(a.filter((k) => !b.includes(k))).toEqual([]);
  });
});
