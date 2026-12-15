// Step 0 contract: MetaState.story is opaque for the core and survives prestige, save and load (plan section 6).
import { describe, expect, it } from "vitest";
import { deserialize, newGame, serialize } from "../../src/core/index.ts";
import { cloneJson, prestige } from "../../src/core/prestige.ts";

const story = { v: 1, seen: ["open.1", "p1.unfold"], flags: ["panelUnfolded"], log: [{ id: "open.1", star: 1, runT: 0 }], skipIntro: false };

describe("meta.story", () => {
  it("survives serialize and deserialize unchanged", () => {
    const s = newGame({ seed: 3, flareMode: "fixed" });
    s.meta.story = cloneJson(story);
    const back = deserialize(serialize(s)).state;
    expect(back.meta.story).toEqual(story);
  });
  it("survives prestige (copied, not shared)", () => {
    const s = newGame({ seed: 3, flareMode: "fixed" });
    s.meta.story = cloneJson(story);
    s.done = true;
    s.wrap = { seeds: 10, speedBonus: 0, time: 100 };
    const n = prestige(s)!;
    expect(n.meta.story).toEqual(story);
    expect(n.meta.story).not.toBe(s.meta.story);
  });
  it("old saves without story stay valid", () => {
    const s = newGame({ seed: 4, flareMode: "fixed" });
    expect(s.meta.story).toBeUndefined();
    expect(deserialize(serialize(s)).state.meta.story).toBeUndefined();
  });
  it("cloneJson works without structuredClone (Safari < 15.4)", () => {
    const keep = globalThis.structuredClone;
    // @ts-expect-error simulate old Safari
    delete globalThis.structuredClone;
    try {
      const c = cloneJson(story);
      expect(c).toEqual(story);
      expect(c).not.toBe(story);
    } finally {
      globalThis.structuredClone = keep;
    }
  });
});
