// Fixtures for the e2e tests and the acceptance screenshots (plan 7.5, owner: lead).
// Each fixture is a real save (core + story director played together with the test player), so the
// story layer, unlocks and goal row on load match what a player would see at that point.
//   MAKE_FIXTURES=1 npx vitest run tests/fixtures   -> regenerates tests/fixtures/*.json
//   npx vitest run tests/fixtures                   -> checks that every fixture loads
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catchFlare, deserialize, drainEvents, flareVisible, newGame, noteInput, runShop, serialize, setCompanionDial, setDial, tap, tick, type GameState } from "../../src/core/index.ts";
import { speedDial } from "../../tools/player.ts";
import { createStory } from "../../src/story/director.ts";
import type { StoryDirector, StoryOutput } from "../../src/story/types.ts";

export const FIXTURES = ["p1", "flare", "p2", "p3order", "p4", "p5ring3", "final", "wrap"] as const;
export type FixtureName = (typeof FIXTURES)[number];

const dir = new URL("./", import.meta.url).pathname;

interface Sim {
  s: GameState;
  story: StoryDirector;
  out: StoryOutput;
  ms: number;
}

function step(x: Sim, dt: number): void {
  const s = x.s;
  noteInput(s);
  if (s.phase <= 2) for (let i = 0; i < Math.max(1, Math.round(3 * dt)); i++) tap(s);
  tick(s, dt);
  if (flareVisible(s) && s.t > 121) catchFlare(s);
  if (s.rep && !s.finalAct) {
    setDial(s, speedDial(s));
    if (s.swarms.length > 1) setCompanionDial(s, 0.25);
  }
  runShop(s, "player");
  x.ms += dt * 1000;
  x.out = x.story.update(s, drainEvents(s), x.ms, "en");
}

function until(x: Sim, cond: (x: Sim) => boolean, limitS = 400 * 3600): void {
  const t0 = x.s.t;
  while (!cond(x) && x.s.t - t0 < limitS) step(x, x.s.phase <= 2 ? 0.1 : x.s.phase <= 3 ? 0.5 : 1);
  if (!cond(x)) throw new Error("fixture condition not reached");
}

function make(): Record<FixtureName, string> {
  const s = newGame({ seed: 1, flareMode: "fixed" });
  const story = createStory(undefined);
  const x: Sim = { s, story, out: story.update(s, [], 0, "en"), ms: 0 };
  for (let ms = 100; ms <= 4000; ms += 100) x.out = story.update(s, drainEvents(s), ms, "en");
  x.ms = 4000;
  story.panelTapped(4000);
  const res: Partial<Record<FixtureName, string>> = {};
  const snap = (n: FixtureName) => {
    s.meta.story = story.save();
    res[n] = serialize(s, 0);
  };
  until(x, (y) => y.s.t >= 20);
  snap("p1");
  until(x, (y) => y.s.t >= 120.5 && flareVisible(y.s), 200);
  // the flare fixture keeps the flare uncaught (caught only after t > 121 in step)
  snap("flare");
  until(x, (y) => y.s.phase >= 2);
  for (let i = 0; i < 30; i++) step(x, 0.1);
  snap("p2");
  until(x, (y) => y.s.phase >= 3 && y.out.goal.kind === "order" && y.out.goal.progress < 0.9);
  snap("p3order");
  until(x, (y) => y.s.phase >= 4);
  for (let i = 0; i < 20; i++) step(x, 1);
  snap("p4");
  until(x, (y) => y.s.phase >= 5 && y.s.swarms[0].closed >= 3);
  snap("p5ring3");
  until(x, (y) => y.s.finalAct);
  for (let i = 0; i < 60; i++) step(x, 1);
  snap("final");
  until(x, (y) => y.s.done);
  for (let i = 0; i < 30; i++) step(x, 1);
  snap("wrap");
  return res as Record<FixtureName, string>;
}

describe("fixtures", () => {
  if (process.env.MAKE_FIXTURES === "1") {
    it("regenerate", () => {
      const all = make();
      for (const n of FIXTURES) writeFileSync(dir + n + ".json", all[n] + "\n");
    });
  }
  for (const n of FIXTURES) {
    it(`${n} loads with a valid story state`, () => {
      const f = dir + n + ".json";
      expect(existsSync(f), f).toBe(true);
      const { state } = deserialize(readFileSync(f, "utf8").trim());
      const st = state.meta.story as { v: number; seen: string[] };
      expect(st.v).toBe(1);
      expect(st.seen.length).toBeGreaterThan(0);
    });
  }
});
