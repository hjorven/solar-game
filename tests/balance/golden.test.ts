// Golden tests against the stage-2/4 simulation (03-design.md §9.2). Test player plays the real core.
import { describe, expect, it } from "vitest";
import { play, type RunOptions } from "../../tools/player.ts";
import { speedBonus } from "../../src/core/prestige.ts";
import { REF_MIN } from "../../src/core/balance.ts";
import { newGame, emptyMeta } from "../../src/core/state.ts";
import { noteInput, tap } from "../../src/core/commands.ts";
import { tick } from "../../src/core/tick.ts";
import { runShop } from "../../src/core/automation.ts";

const min = (s: number) => s / 60;
const within = (x: number, target: number, tol: number) => {
  expect(x, `${x.toFixed(1)} vs ${target} ±${tol * 100} %`).toBeGreaterThanOrEqual(target * (1 - tol));
  expect(x, `${x.toFixed(1)} vs ${target} ±${tol * 100} %`).toBeLessThanOrEqual(target * (1 + tol));
};
const GRID = Array.from({ length: 14 }, (_, i) => Math.round((0.3 + 0.05 * i) * 100) / 100);
function bestFixed(o: RunOptions) {
  let best = { dial: 0, t: Infinity, act: 0 };
  for (const d of GRID) {
    const r = play({ ...o, dial: d });
    if (r.done && r.t < best.t) best = { dial: d, t: r.t, act: r.actLen ?? 0 };
  }
  return best;
}

// Targets: corrected reference script tools/reference/sim_ref.py (sim_stufe4 + fixes from the core review:
// replication unlocked offline, taps only in phases 1-2, queued Mercury buys Thin Film), run by
// tools/reference/targets.py. See /mnt/project-files/spielideen/sonnensegel/bau/kernkorrektur.md.
const near = (x: number, target: number, tol: number, floor = 0) => {
  const d = Math.max(target * tol, floor);
  expect(Math.abs(x - target), `${x.toFixed(2)} vs ${target} ±${d.toFixed(2)}`).toBeLessThanOrEqual(d);
};

describe("star 1, active", () => {
  const r = play({ star: 1, dial: 0.65 });
  it("phase ends 2.4 / 11.9 / 38.2 / 83.3 / 158.8 min ±5 %", () => {
    near(min(r.phases[1]), 2.4, 0.05, 0.25);
    near(min(r.phases[2]), 11.9, 0.05);
    near(min(r.phases[3]), 38.2, 0.05);
    near(min(r.phases[4]), 83.3, 0.05);
    near(min(r.t), 158.8, 0.05);
  });
  it("ring times ±3 % (at least 1 min)", () => {
    const soll = [98.9, 106.6, 114.3, 122.0, 128.2, 133.8, 139.3, 143.4, 146.8, 150.0, 153.2, 158.8];
    soll.forEach((t, i) => near(min(r.rings[i]), t, 0.03, 1));
  });
  it("Mercury used ≈ 19 % (±2 points)", () => {
    expect(Math.abs(r.mined - 0.192)).toBeLessThan(0.02);
  });
  it("longest purchase pause under 5 min", () => {
    expect(r.maxPause).toBeLessThan(300);
  });
  it("speed bonus: active +2, rule of thumb +2", () => {
    expect(speedBonus(REF_MIN[0], r.t)).toBe(2);
    expect(speedBonus(REF_MIN[0], play({ star: 1, policy: "speed" }).t)).toBe(2);
  });
});

describe("first purchase", () => {
  it("after about 6 s (±3)", () => {
    const s = newGame({ seed: 1, flareMode: "fixed" });
    let first = -1;
    while (s.t < 60 && first < 0) {
      noteInput(s);
      for (let i = 0; i < 3; i++) tap(s);
      tick(s, 1);
      if (runShop(s, "player") > 0) first = s.t;
    }
    within(first, 6, 0.5);
  });
});

describe("profiles", () => {
  it("casual (visit every 10 min), dial 70 %: 185.6 min ±5 %, no speed bonus", () => {
    const r = play({ star: 1, profile: "casual", dial: 0.7 });
    near(min(r.t), 185.6, 0.05);
    expect(speedBonus(REF_MIN[0], r.t)).toBe(0);
  });
  it("casual, offline 95 %: 264 min ±5 %, but finishes", () => {
    const r = play({ star: 1, profile: "casual", dial: 0.95 });
    expect(r.done).toBe(true);
    near(min(r.t), 264, 0.05);
  });
  it("daily (first 20 min, then every 3 h), start dial 50 %: 9.09 h ±10 %, ring 11 before the 9-h visit", () => {
    const r = play({ star: 1, profile: "daily", dial: 0.5, tmax: 72 * 3600 });
    expect(r.done).toBe(true);
    near(r.t / 3600, 9.09, 0.1);
    expect(r.rings[10]).toBeLessThan(9 * 3600);
  });
  it("bonus ×8: 47.4 min ±5 % (best fixed dial)", () => {
    const b = bestFixed({ star: 1, seeds: 70 });
    near(min(b.t), 47.4, 0.05);
  });
  it("dial 95 % at least 30 % slower than 65 %, 30 % at least 25 % slower", () => {
    const r65 = play({ star: 1, dial: 0.65 }).t;
    expect(play({ star: 1, dial: 0.95 }).t).toBeGreaterThanOrEqual(r65 * 1.3);
    expect(play({ star: 1, dial: 0.3 }).t).toBeGreaterThanOrEqual(r65 * 1.25);
  });
});

describe("stars 1-7", () => {
  const SOLL = [158.8, 79.6, 73.2, NaN, 74.8, 73.4, 59.9]; // reference script, star 4 only measured
  const rows: string[] = [];
  let seeds = 0;
  for (let st = 1; st <= 7; st++) {
    const sd = seeds;
    seeds += 12;
    it(`star ${st}: best fixed dial ±5 %, rule of thumb, speed bonus, final act 5-12 min`, () => {
      const b = bestFixed({ star: st, seeds: sd });
      const sp = play({ star: st, seeds: sd, policy: "speed" });
      rows.push(`star ${st}: best ${b.dial} -> ${min(b.t).toFixed(1)} min, rule of thumb ${min(sp.t).toFixed(1)} min`);
      console.log(rows[rows.length - 1]);
      if (!Number.isNaN(SOLL[st - 1])) near(min(b.t), SOLL[st - 1], 0.05);
      expect(speedBonus(REF_MIN[st - 1], b.t), "active best dial ≈ +2").toBe(2);
      expect(sp.done).toBe(true);
      if (st === 7) expect(sp.t).toBeGreaterThanOrEqual(b.t * 1.3);
      else if (st !== 4) expect(sp.t).toBeLessThanOrEqual(b.t * 1.05);
      expect(b.act).toBeGreaterThanOrEqual(299);
      expect(b.act).toBeLessThanOrEqual(12 * 60);
    });
  }
});

describe("no dead ends", () => {
  for (let st = 1; st <= 7; st++) {
    it(`star ${st}: dial 5 % .. 95 % (15 % steps) all reach 100 %, act 5-12 min`, () => {
      for (const d of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
        const r = play({ star: st, seeds: 12 * (st - 1), dial: d, tmax: 60 * 3600 });
        expect(r.done, `star ${st} dial ${d}`).toBe(true);
        expect(r.actLen!).toBeGreaterThanOrEqual(299);
        expect(r.actLen!).toBeLessThanOrEqual(12 * 60);
      }
    });
  }
  it("long absences: star 3 and endless belt stars, 24 h away before ring 8, still finish", () => {
    const cases: { star: number; seed: number }[] = [{ star: 3, seed: 1 }];
    for (let seed = 1; cases.length < 3 && seed < 5000; seed++) {
      const s = newGame({ seed, star: 0 });
      if (s.star.rules.includes("belt")) cases.push({ star: 0, seed });
    }
    for (const c of cases) {
      // daily-like: first 20 min active, then one visit per 24 h (card "long absence")
      const r = play({ star: c.star, seed: c.seed, seeds: 84, profile: "daily", dial: 0.65, cards: ["longAbsence"], tmax: 10 * 24 * 3600, visitEvery: 24 * 3600 });
      expect(r.done, `star ${c.star} seed ${c.seed}`).toBe(true);
    }
  });
  it("endless: random stars with every allowed rule pair, three dial settings, finish", () => {
    const rules = ["flares", "belt", "binary", "white", "decay", "lift"];
    const seen = new Set<string>();
    let seed = 1;
    const meta = emptyMeta();
    void meta;
    while (seen.size < 14 && seed < 5000) {
      const s = newGame({ seed, star: 0 });
      const key = [...s.star.rules].sort().join("+");
      seed++;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const d of [0.2, 0.5, 0.8]) {
        const r = play({ star: 0, seed: seed - 1, seeds: 84, dial: d, tmax: 60 * 3600 });
        expect(r.done, `endless ${key} dial ${d}`).toBe(true);
      }
    }
    expect(seen.size).toBe(14); // 15 pairs minus belt+white
    void rules;
  });
});

describe("tick size", () => {
  it("0.1 s and 1 s steps differ at most 2 % (measured 0.55 %)", () => {
    const a = play({ star: 1, dial: 0.65, dt: 1 });
    const b = play({ star: 1, dial: 0.65, dt: 0.1 });
    expect(Math.abs(b.t / a.t - 1)).toBeLessThan(0.02);
  });
});
