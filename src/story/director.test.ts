// Acceptance A (team-a.md, section "Abnahme A" 2.1 to 2.9) with the real core.
import { describe, expect, it } from "vitest";
import { drainEvents, newGame, tick, type GameState } from "../core/index.ts";
import { prestige } from "../core/commands.ts";
import { enterPhase } from "../core/swarm.ts";
import { createStory } from "./director.ts";
import { LineQueue } from "./queue.ts";
import { firstMinutes } from "./sim.test-helpers.ts";
import type { StoryDirector, StoryOutput } from "./types.ts";

/** subsequence check */
function inOrder(seq: string[], want: string[]): boolean {
  let i = 0;
  for (const x of seq) if (x === want[i]) i++;
  return i === want.length;
}

/** run frames without the core (state frozen or advanced by `adv`), collect shown line ids */
function frames(story: StoryDirector, s: GameState, n: number, t0: number, stepMs = 100, adv = 0): { shown: string[]; outs: StoryOutput[] } {
  const shown: string[] = [];
  const outs: StoryOutput[] = [];
  let last = "";
  for (let i = 0; i < n; i++) {
    if (adv) tick(s, adv);
    const o = story.update(s, drainEvents(s), t0 + i * stepMs, "en");
    outs.push(o);
    if (o.line && o.line.id !== last) {
      last = o.line.id;
      shown.push(o.line.id);
    }
  }
  return { shown, outs };
}

/** an old save in phase 3 (no meta.story) */
function phase3State(): GameState {
  const s = newGame({ seed: 2, flareMode: "fixed" });
  s.gen.cell = 30;
  s.gen.wing = 20;
  s.gen.smallsat = 15;
  s.owned.push("station", "moon", "arCoating", "drone");
  s.run.purchases = 80;
  enterPhase(s, 2);
  enterPhase(s, 3);
  s.t = 2400;
  drainEvents(s);
  tick(s, 0.1);
  drainEvents(s);
  return s;
}

describe("story director", () => {
  it("2.1 first three minutes: line order with the real core", () => {
    const story = createStory(undefined);
    const r = firstMinutes(story, 300);
    // p1.buy ("Build a second cell") is dropped when the cell is bought before the line gets its turn
    // (integration play test: it came 4 s after the purchase). The simulated player buys at once.
    const want = ["open.1", "open.2", "p1.unfold", "p1.first", "mark.beam", "mark.lamp", "p1.wing", "p1.flare", "p1.flareOk", "p1.smallsat", "p1.ghost", "p1.out", "p2.in"];
    expect(inOrder(r.shown, want), r.shown.join(" ")).toBe(true);
    if (r.shown.includes("p1.buy")) expect(r.shown.indexOf("p1.buy")).toBeLessThan(r.shown.indexOf("p1.first"));
    const logged = story.save().log.map((e) => e.id);
    for (const m of ["mark.fridge", "mark.house"]) expect(r.shown.includes(m) || logged.includes(m), m).toBe(true);
    expect(r.s.phase).toBe(2);
  });

  it("2.2 clock stands until the panel is tapped", () => {
    const story = createStory(undefined);
    const s = newGame({ seed: 1, flareMode: "fixed" });
    for (let ms = 0; ms < 20000; ms += 100) expect(story.update(s, [], ms, "en").clockRunning).toBe(false);
    const o = story.update(s, [], 20000, "en");
    expect(o.unlocks.has("dock")).toBe(false);
    expect(o.goal.kind).toBe("action");
    expect(o.scene.highlight).toBe("panel");
    story.panelTapped(20100);
    const o2 = story.update(s, [], 20200, "en");
    expect(o2.clockRunning).toBe(true);
    expect(o2.unlocks.has("dock")).toBe(true);
    expect(o2.scene.panelOpen).toBe(true);
  });

  it("2.3 priorities: P1, P3, P2 due together come as P3, P2, P1; no replacement before minMs", () => {
    const q = new LineQueue();
    q.push("a1", 1, 0);
    q.push("c3", 3, 0);
    q.push("b2", 2, 0);
    const shown: { id: string; at: number }[] = [];
    const dropped: { id: string }[] = [];
    const chars = () => 40;
    for (let now = 0; now < 20000; now += 50) {
      const a = q.active;
      const it = q.step(now, chars, dropped as never);
      if (it) {
        if (a && now < a.shownAt + a.ttl) expect(now - a.shownAt).toBeGreaterThanOrEqual(a.minMs);
        shown.push({ id: it.id, at: now });
      }
    }
    expect(shown.map((x) => x.id)).toEqual(["c3", "b2", "a1"]);
    expect(shown[1].at - shown[0].at).toBe(2500 + 30 * 40);
    expect(dropped).toEqual([]);
  });

  it("2.3 marks waiting longer than 10 s go to the log only", () => {
    const q = new LineQueue();
    q.push("p3a", 3, 0);
    q.push("p3b", 3, 0);
    q.push("p3c", 3, 0);
    q.push("mark", 1, 0);
    const dropped: { id: string }[] = [];
    const shown: string[] = [];
    for (let now = 0; now < 30000; now += 100) {
      const it = q.step(now, () => 45, dropped as never);
      if (it) shown.push(it.id);
    }
    expect(shown).toEqual(["p3a", "p3b", "p3c"]);
    expect(dropped.map((d) => d.id)).toEqual(["mark"]);
  });

  it("2.5 save -> JSON -> load keeps seen, log, pending, orders", () => {
    const story = createStory(undefined);
    firstMinutes(story, 200);
    const a = story.save();
    expect(a.seen.length).toBeGreaterThan(10);
    expect(a.log.length).toBeGreaterThan(10);
    const b = createStory(JSON.parse(JSON.stringify(a))).save();
    expect(b.seen).toEqual(a.seen);
    expect(b.log).toEqual(a.log);
    expect(b.pending).toEqual(a.pending);
    expect(b.orders).toEqual(a.orders);
    expect(b.flags).toEqual(a.flags);
  });

  it("2.5 invalid saves start fresh", () => {
    for (const bad of [null, 5, "x", { v: 2, seen: [], flags: [], log: [] }, { v: 1, seen: "no", flags: [], log: [] }]) {
      const st = createStory(bad).save();
      expect(st.seen).toEqual([]);
      expect(st.log).toEqual([]);
    }
  });

  it("2.5 save and load between fin.1 and fin.2: fin.2 still comes", () => {
    const s = newGame({ seed: 5, flareMode: "fixed" });
    s.owned.push("station", "moon", "belt", "mercury", "thinFilm");
    s.run.purchases = 500;
    for (let p = 2; p <= 5; p++) enterPhase(s, p);
    s.swarms[0].closed = 11;
    s.t = 20000;
    drainEvents(s);
    const story = createStory(undefined);
    frames(story, s, 600, 0); // settle old-save start
    s.finalAct = true;
    s.events.push({ type: "finalActBegan" });
    let r = frames(story, s, 300, 100000, 100, 0.1); // 30 s
    expect(r.shown).toContain("fin.1");
    expect(story.save().pending?.some((p) => p.line === "fin.2")).toBe(true);
    // reload 30 s later: fin.2 still pending in game time
    const saved = JSON.parse(JSON.stringify(story.save()));
    const story2 = createStory(saved);
    r = frames(story2, s, 900, 200000, 100, 0.1); // 90 s more
    expect(r.shown).toContain("fin.2");
    const e = story2.save().log.find((x) => x.id === "fin.2")!;
    expect(e.readBy).toBe("mika");
    expect(e.year).toBe(2104);
    // and a reload after the time passed (offline): fin.2 comes 3 s after loading
    const story3 = createStory(saved);
    s.t += 500;
    const r3 = frames(story3, s, 100, 300000);
    const out = r3.outs.find((o) => o.line?.id === "fin.2");
    expect(out).toBeTruthy();
    expect(out!.line!.shownAt - 300000).toBeGreaterThanOrEqual(3000);
    expect(out!.line!.shownAt - 300000).toBeLessThan(4000);
  });

  it("2.6 star change: seen and log stay, flags and orders cleared, wrap.1 then s2.in, d2.1 after 30 s", () => {
    const story = createStory(undefined);
    const r = firstMinutes(story, 200);
    const s = r.s;
    const before = story.save();
    s.done = true;
    s.wrap = { seeds: 10, speedBonus: 0, time: s.t };
    const ns = prestige(s)!;
    expect(ns).toBeTruthy();
    story.newRun();
    const mid = story.save();
    expect(mid.seen).toEqual(before.seen);
    expect(mid.log).toEqual(before.log);
    expect(mid.flags).toEqual([]);
    expect(mid.orders).toEqual([]);
    const shown: string[] = [];
    let last = "";
    let d21: StoryOutput["line"] = null;
    let first: StoryOutput | null = null;
    for (let i = 0; i < 600; i++) {
      tick(ns, 0.1);
      const o = story.update(ns, drainEvents(ns), 1e6 + i * 100, "en");
      first ??= o;
      if (o.line && o.line.id !== last) {
        last = o.line.id;
        shown.push(o.line.id);
        if (o.line.id === "d2.1") d21 = o.line;
      }
    }
    expect(first!.clockRunning).toBe(true);
    expect(first!.unlocks.has("hud.earth")).toBe(true);
    expect(shown[0]).toBe("wrap.1");
    expect(shown[1]).toBe("s2.in");
    expect(d21).toBeTruthy();
    expect(d21!.tag).toBe("MIKA · 4 Y AGO");
    const log = story.save().log;
    const tIn = log.find((e) => e.id === "s2.in")!.runT;
    const tD = log.find((e) => e.id === "d2.1")!.runT;
    expect(tD - tIn).toBeGreaterThanOrEqual(30);
    expect(story.logLines("de").find((l) => l.id === "d2.1")!.tag).toBe("MIKA · VOR 4 J");
  });

  it("2.7 old save (phase 3, no meta.story): skipIntro, clock running, phase-3 unlocks, no phase-1 line", () => {
    const s = phase3State();
    const story = createStory(undefined);
    const r = frames(story, s, 1200, 0, 100, 0.1);
    const o = r.outs[0];
    expect(story.save().skipIntro).toBe(true);
    expect(o.clockRunning).toBe(true);
    for (const u of ["hud.energy", "hud.power", "hud.mass", "scale", "goal", "dock", "more", "amount", "tab.projects", "auto"] as const) expect(o.unlocks.has(u), u).toBe(true);
    expect(o.unlocks.has("dial")).toBe(false);
    expect(o.unlocks.has("hud.earth")).toBe(false);
    expect(r.shown.filter((id) => /^(open|p1|p2|p3)\./.test(id) || ["mark.beam", "mark.lamp", "mark.fridge", "mark.house"].includes(id))).toEqual([]);
    expect(story.save().flags).toContain("ordersOpen");
  });

  it("2.8 return after 4 h: back line with time and count", () => {
    const s = phase3State();
    const story = createStory(undefined);
    frames(story, s, 300, 0, 100, 0.1);
    story.noteReturn(4 * 3600, { id: "rover", n: 38 });
    const r = frames(story, s, 600, 100000, 100, 0.1);
    const o = r.outs.find((x) => x.line?.id === "back");
    expect(o).toBeTruthy();
    expect(o!.line!.text).toContain("4 h");
    expect(o!.line!.text).toContain("38 ×");
    expect(o!.line!.voice).toBe("ines");
    // short absences: nothing
    story.noteReturn(120, null);
    const r2 = frames(story, s, 300, 300000, 100, 0.1);
    expect(r2.shown).not.toContain("back");
  });

  it("2.9 performance: 10 000 updates in phase 5 under 200 ms", () => {
    const s = newGame({ seed: 7, flareMode: "fixed" });
    s.owned.push("station", "moon", "belt", "mercury", "thinFilm", "drone", "stationControl", "logisticsAI");
    s.run.purchases = 900;
    s.gen.cell = 100;
    s.F = 1e6;
    s.nF = 100;
    for (let p = 2; p <= 5; p++) enterPhase(s, p);
    s.t = 30000;
    tick(s, 0.1);
    drainEvents(s);
    const story = createStory(undefined);
    for (let i = 0; i < 200; i++) story.update(s, [], i * 16, "en"); // warm-up
    const t0 = performance.now();
    for (let i = 0; i < 10000; i++) story.update(s, [], 5000 + i * 16, "en");
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(200);
  });

  it("goal row and scale: structured values, anchors always visible", () => {
    const story = createStory(undefined);
    const r = firstMinutes(story, 30);
    const o = r.last;
    expect(o.goal.kind).toBe("mark");
    expect(o.goal.markW).toBe(10);
    const ids = o.scale.marks.map((m) => m.id);
    expect(ids).toContain("humanity");
    expect(ids).toContain("sun");
    expect(ids).toContain("nightlight");
    expect(o.scale.hidden.length + ids.length).toBe(14);
    expect(o.scale.k).toBeNull();
    expect(o.scene.beam).toBe(true);
    expect(o.scene.earthLights).toBeGreaterThan(0);
  });

  it("orders: one at a time, thanks line when done, no numbers changed", () => {
    const s = phase3State();
    const story = createStory(undefined);
    frames(story, s, 50, 0, 100, 0.1);
    s.t += 100;
    s.m.flowE = 1; // project far away
    frames(story, s, 10, 10000);
    const st = story.save();
    expect(st.orders?.length).toBe(1);
    const id = st.orders![0].id;
    expect(id).toBe("o.rovers");
    const E = s.E;
    s.mass.rover = 10;
    const r = frames(story, s, 200, 20000);
    expect(s.E).toBe(E);
    expect(story.save().orders![0].done).toBe(true);
    expect(r.outs.some((o) => o.goal.kind === "order" && o.goal.progress === 1)).toBe(true);
    expect(r.shown).toContain("o.rovers.ok");
  });
});
