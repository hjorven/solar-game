import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENTS,
  BUILDING,
  ETA_CAP,
  REP_CAP,
  arrangeRing,
  buildingCost,
  buy,
  catchFlare,
  costK,
  deserialize,
  dialReadings,
  emptyMeta,
  exportText,
  importText,
  maxAffordable,
  maxK,
  newGame,
  noteInput,
  powerGen,
  powerSwarm,
  prestige,
  ringFill,
  ringForecast,
  sceneView,
  serialize,
  setDial,
  speedBonus,
  startOffline,
  tap,
  tick,
  timeToAfford,
  checksum,
  type GameState,
} from "../../src/core/index.ts";
import { SaveError, migrate } from "../../src/core/save.ts";
import { milestoneMult } from "../../src/core/balance.ts";
import { enterPhase } from "../../src/core/swarm.ts";
import { endlessStar, starTarget } from "../../src/core/stars.ts";
import { play } from "../../tools/player.ts";

const fresh = (o: Parameters<typeof newGame>[0] = {}) => newGame({ seed: 7, flareMode: "fixed", ...o });

/** state jumped to phase 5 with some factories */
function phase5(o: Parameters<typeof newGame>[0] = {}): GameState {
  const s = fresh(o);
  s.owned.push("station", "moon", "belt", "thinFilm", "mercury");
  s.rho = 0.004;
  s.phase = 4;
  s.F = 200;
  s.nF = 10;
  s.swarms[0].A = 1e5;
  s.E = 1e12;
  s.M = 1e7;
  enterPhase(s, 5);
  return s;
}

describe("economy", () => {
  it("cost of the n-th building and bulk = sum of singles", () => {
    expect(costK(10, 0, 1)).toBeCloseTo(10);
    expect(costK(10, 3, 1)).toBeCloseTo(10 * 1.15 ** 3);
    let sum = 0;
    for (let i = 0; i < 25; i++) sum += 10 * 1.15 ** (5 + i);
    expect(costK(10, 5, 25)).toBeCloseTo(sum, 6);
  });
  it("max with closed formula matches the sum formula", () => {
    for (const have of [9, 10, 11, 1e3, 12345.6, 1e9]) {
      const k = maxK(10, 4, have);
      expect(costK(10, 4, k)).toBeLessThanOrEqual(have);
      expect(costK(10, 4, k + 1)).toBeGreaterThan(have);
    }
  });
  it("max with two cost kinds takes the smaller k", () => {
    const s = fresh();
    s.phase = 3;
    s.E = 1e9;
    s.M = 650; // lunar plant costs 300 t, next 345 t
    expect(maxAffordable(s, "plant")).toBe(2);
    expect(buy(s, "plant", "max")).toBe(2);
  });
  it("milestones ×2 at 10, 25, 50, 100, then every 50", () => {
    expect(milestoneMult(9)).toBe(1);
    expect(milestoneMult(10)).toBe(2);
    expect(milestoneMult(25)).toBe(4);
    expect(milestoneMult(50)).toBe(8);
    expect(milestoneMult(100)).toBe(16);
    expect(milestoneMult(149)).toBe(16);
    expect(milestoneMult(150)).toBe(32);
    expect(milestoneMult(200)).toBe(64);
    expect(BUILDING.foundry.milestones).toBe(false);
    expect(BUILDING.calib.milestones).toBe(false);
  });
  it("milestone events fire at 10 and 25", () => {
    const s = fresh();
    s.E = 1e6;
    buy(s, "cell", 24);
    const ms = s.events.filter((e) => e.type === "milestone").map((e) => (e as { n: number }).n);
    expect(ms).toEqual([10, 25]);
  });
  it("dial ignores NaN / Infinity, rounds to 5 % steps; fractional quantities are floored", () => {
    const s = phase5();
    expect(setDial(s, NaN)).toBe(false);
    expect(setDial(s, Infinity)).toBe(false);
    expect(s.dial).toBe(0.5);
    setDial(s, 0.67);
    expect(s.dial).toBe(0.65);
    const t = fresh();
    t.E = 1e6;
    expect(buy(t, "cell", 2.7)).toBe(2);
    expect(buy(t, "cell", 0.5)).toBe(0);
    expect(buy(t, "cell", NaN)).toBe(0);
    expect(maxK(10, 0, Infinity)).toBe(0);
    expect(maxK(10, 0, NaN)).toBe(0);
  });
  it("buying ×10 without enough energy buys nothing", () => {
    const s = fresh();
    s.E = 50;
    expect(buy(s, "cell", 10)).toBe(0);
    expect(s.E).toBe(50);
  });
});

describe("swarm", () => {
  it("efficiency never above 50 %, swarm never above half the star", () => {
    const s = phase5();
    s.eta = 0.5;
    s.kal = 500;
    s.swarms[0].A = s.swarms[0].target;
    expect(powerSwarm(s)).toBeCloseTo(s.swarms[0].target * s.star.flux * ETA_CAP, -10);
    expect(powerSwarm(s) / (s.swarms[0].target * s.star.flux)).toBeLessThanOrEqual(0.5 + 1e-12);
  });
  it("replication never uses more than 80 % of power", () => {
    const s = phase5();
    s.F = 1e9;
    s.dial = 0.95;
    noteInput(s);
    tick(s, 0.1);
    const d = dialReadings(s);
    expect(d.repShare).toBeLessThanOrEqual(REP_CAP + 1e-9);
    expect(d.throttled).toBe(true);
  });
  it("manufacturing tiers do not change replication", () => {
    const a = phase5();
    const b = phase5();
    b.fmul = 27;
    a.E = b.E = 1e30;
    a.dial = b.dial = 0.5;
    a.swarms[0].A = b.swarms[0].A = 1e12; // plenty of power, no throttle
    tick(a, 1);
    tick(b, 1);
    expect(a.m.newFRate).toBeCloseTo(b.m.newFRate, 6);
  });
  it("ring 1 = 10× start area (min 0.1 km²), factor ~35.3 in star 1", () => {
    const s = phase5();
    const w = s.swarms[0];
    expect(w.rings[0]).toBeCloseTo(1e6, -1);
    expect(w.rings[11]).toBeCloseTo(w.target, -10);
    const s2 = fresh();
    s2.phase = 4;
    s2.swarms[0].A = 4e4;
    enterPhase(s2, 5);
    const f = s2.swarms[0].rings[1] / s2.swarms[0].rings[0];
    expect(f).toBeGreaterThan(34);
    expect(f).toBeLessThan(37);
    const s3 = fresh();
    s3.phase = 4;
    s3.swarms[0].A = 10;
    enterPhase(s3, 5);
    expect(s3.swarms[0].rings[0]).toBeCloseTo(1e5, 3);
  });
  it("ring fill grows in log scale", () => {
    const s = phase5();
    const w = s.swarms[0];
    w.A = Math.sqrt(w.ringBase * w.rings[0]);
    expect(ringFill(w)).toBeCloseTo(0.5, 6);
  });
  it("final act only after ring 11 and with 5 min rest, dial locked, ≥ 5 min", () => {
    const s = phase5();
    const w = s.swarms[0];
    w.A = w.rings[9] * 1.01;
    s.F = 1;
    noteInput(s);
    tick(s, 1);
    expect(s.finalAct).toBe(false);
    w.A = w.rings[10] * 1.001;
    s.F = (2 * (w.target - w.A)) / 300;
    noteInput(s);
    tick(s, 0.1);
    expect(w.closed).toBe(11);
    expect(s.finalAct).toBe(true);
    expect(setDial(s, 0.9)).toBe(false);
    expect(s.dial).toBe(0); // dial visibly at 0 % in the final act
    const t0 = s.t;
    while (!s.done && s.t < t0 + 3600) {
      noteInput(s);
      tick(s, 1);
    }
    expect(s.done).toBe(true);
    expect(s.t - t0).toBeGreaterThanOrEqual(299);
    expect(s.t - t0).toBeLessThan(310);
  });
  it("final act waits without input in the last 60 s", () => {
    const s = phase5();
    const w = s.swarms[0];
    w.A = w.rings[10] * 1.0001;
    s.F = 1e30;
    s.lastInput = -1000;
    s.t = 100;
    tick(s, 1);
    tick(s, 1);
    expect(s.finalAct).toBe(false);
    expect(w.A).toBeLessThanOrEqual(w.rings[10] * 1.0001 + 1);
  });
  it("star 3: ring 8 locked without graphene", () => {
    const s = phase5({ star: 3, meta: { ...emptyMeta(), starsDone: 2 } });
    const w = s.swarms[0];
    w.A = w.rings[7] * 2;
    noteInput(s);
    tick(s, 0.1);
    expect(w.closed).toBe(7);
    s.owned.push("graphene");
    w.A = w.rings[7] * 1.01;
    tick(s, 0.1);
    expect(w.closed).toBe(8);
  });
  it("star 3: waiting at the ring-8 lock uses no material; 24 h away, then the run still ends", () => {
    const s = fresh({ star: 3, meta: { ...emptyMeta(), starsDone: 2, seeds: 24 } });
    s.owned.push("station", "moon", "belt", "thinFilm", "mercury");
    s.rho = 0.004;
    s.phase = 4;
    s.F = 1e6;
    s.nF = 10;
    s.swarms[0].A = 1e5;
    s.E = 1e12;
    s.M = 1e7;
    enterPhase(s, 5);
    s.dial = 0.65;
    s.autoOn[3] = false; // automation 4 off: graphene is still bought by the lock rule
    s.swarms[0].A = s.swarms[0].rings[7] * 0.999;
    s.E = 0;
    const mined0 = s.mined;
    startOffline(s, 600).runAll();
    // area held below ring 8; material use only for replication, tiny
    expect(s.swarms[0].A).toBeLessThan(s.swarms[0].rings[7]);
    expect((s.mined - mined0) / s.star.src).toBeLessThan(0.01);
    s.meta.cards.push("longAbsence");
    startOffline(s, 24 * 3600).runAll();
    expect(s.mined / s.star.src).toBeLessThan(0.5);
    // back online: the run ends
    let n = 0;
    while (!s.done && n < 20 * 3600) {
      noteInput(s);
      tick(s, 1);
      n++;
    }
    expect(s.done).toBe(true);
  });
  it("star 5: 2,275 W/m² and 100× area", () => {
    const s = fresh({ star: 5 });
    expect(s.star.flux).toBe(2275);
    expect(s.swarms[0].target / starTarget(1, 9100)).toBeCloseTo(100, 6);
  });
  it("star 6: decay only while replicating, at most half of new factories, not in the final act", () => {
    const s = phase5({ star: 6 });
    s.F = 1e6;
    s.nF = 10;
    s.E = 1e40;
    s.swarms[0].A = 1e15;
    s.dial = 0.5;
    noteInput(s);
    const F0 = s.F;
    tick(s, 1);
    expect(s.F).toBeGreaterThanOrEqual(F0); // net growth: decay ≤ half the new ones
    s.dial = 0;
    const F1 = s.F;
    tick(s, 1);
    expect(s.F).toBe(F1);
  });
  it("star 7: 30 MJ per tonne lifted", () => {
    const s = phase5({ star: 7 });
    s.E = 1e30;
    s.dial = 0;
    s.swarms[0].A = 1e12;
    noteInput(s);
    tick(s, 1);
    expect(s.m.liftE).toBeCloseTo(s.m.sailRate * s.rho * 3e7, -3);
  });
  it("star 2: flares twice as often and ×10", () => {
    const s = fresh({ star: 2 });
    s.E = 0;
    let spawns = 0;
    for (let i = 0; i < 1000; i++) {
      tick(s, 1);
      if (s.events.some((e) => e.type === "flareSpawned")) spawns++;
      if (catchFlare(s)) expect(s.flare.mult).toBe(10);
      s.events.length = 0;
    }
    expect(spawns).toBe(6); // 120, 270, ..., 870
  });
});

describe("taps and flares", () => {
  it("max 10 taps per second, only phases 1 and 2", () => {
    const s = fresh();
    let n = 0;
    for (let i = 0; i < 20; i++) if (tap(s) > 0) n++;
    expect(n).toBe(10);
    s.phase = 3;
    tick(s, 1);
    expect(tap(s)).toBe(0);
  });
  it("tap gives 0.25 J + 1 % of power", () => {
    const s = fresh();
    expect(tap(s)).toBeCloseTo(0.25 + 0.01 * powerGen(s), 9);
  });
  it("flare boost ×7 for 15 s", () => {
    const s = fresh();
    while (s.t < 121) tick(s, 1);
    expect(catchFlare(s)).toBe(true);
    expect(s.flare.mult).toBe(7);
    expect(s.flare.boostUntil - s.t).toBeCloseTo(15, 6);
  });
  it("random flares every 4 to 6 min", () => {
    const s = newGame({ seed: 3 });
    const at: number[] = [];
    while (s.t < 3600) {
      tick(s, 1);
      if (s.events.some((e) => e.type === "flareSpawned")) at.push(s.t);
      s.events.length = 0;
    }
    for (let i = 1; i < at.length; i++) {
      expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(239);
      expect(at[i] - at[i - 1]).toBeLessThanOrEqual(362);
    }
  });
});

describe("automation", () => {
  it("queued project is bought as soon as affordable", () => {
    const s = fresh();
    s.E = 1.5e5;
    tick(s, 0.1);
    expect(s.phase).toBe(2);
  });
  it("not queued: project is not bought by automation", () => {
    const s = fresh();
    s.queued = null;
    s.E = 1.5e5;
    tick(s, 0.1);
    expect(s.phase).toBe(1);
  });
  it("automation with a queued project never delays it (time to project not longer)", () => {
    const s = fresh();
    s.auto = 2;
    s.phase = 2;
    s.owned.push("station");
    s.queued = "moon";
    s.gen = { cell: 30, wing: 20, smallsat: 10, module: 5, mirror: 0, plant: 0 };
    s.E = 3e7;
    const P0 = powerGen(s);
    const T0 = (6e7 - s.E) / P0;
    tick(s, 0.1);
    const T1 = (6e7 - s.E) / powerGen(s);
    expect(T1).toBeLessThanOrEqual(T0 + 0.2);
  });
});

describe("offline", () => {
  it("holds after ring 11, freezes ring 12, no flares, caps at 8 h, ignores negative time", () => {
    const s = phase5();
    const w = s.swarms[0];
    w.A = w.rings[10] * 1.0001;
    s.F = 1e20;
    const job = startOffline(s, 3600);
    job.runAll();
    expect(s.finalAct).toBe(false);
    expect(w.A).toBeLessThanOrEqual(w.rings[10] * 1.0001 * (1 + 1e-9));
    expect(s.events.some((e) => e.type === "flareSpawned")).toBe(false);
    expect(startOffline(s, 20 * 3600).total).toBe(8 * 3600);
    expect(startOffline(s, -500).total).toBe(0);
    s.meta.cards.push("longAbsence");
    expect(startOffline(s, 30 * 3600).total).toBe(24 * 3600);
  });
  it("ring 12 frozen offline", () => {
    const s = phase5();
    const w = s.swarms[0];
    s.finalAct = true;
    w.closed = 11;
    w.A = w.rings[10] * 2;
    w.actRest = w.target - w.A;
    const A0 = w.A;
    startOffline(s, 600).runAll();
    expect(w.A).toBe(A0);
  });
  it("flare catcher catches offline with half effect", () => {
    const s = fresh({ meta: { ...emptyMeta(), cards: ["flareCatcher"] } });
    startOffline(s, 200).runAll();
    expect(s.events.some((e) => e.type === "flareCaught")).toBe(true);
    expect(s.flare.mult).toBe(4);
  });
  it("sliced catch-up equals one pass", () => {
    const a = fresh();
    const b = fresh();
    a.E = b.E = 1e4;
    const ja = startOffline(a, 7200);
    while (!ja.step(0.01));
    startOffline(b, 7200).runAll();
    expect(serialize(a, 0)).toBe(serialize(b, 0));
  });
  it("10-s automation within 1 % of 1-s automation (whole casual star-1 run, in time)", () => {
    const a = play({ star: 1, profile: "casual", dial: 0.7, autoEvery: 1 });
    const b = play({ star: 1, profile: "casual", dial: 0.7, autoEvery: 10 });
    expect(a.done && b.done).toBe(true);
    expect(Math.abs(b.t / a.t - 1)).toBeLessThan(0.01);
  });
  it("online (0.1 s) vs offline (1 s, 10-s automation): time to ring 9 within 1 %", () => {
    const mk = () => {
      const s = phase5();
      s.auto = 4;
      s.dial = 0.65;
      return s;
    };
    const ring9 = (s: GameState, dt: number, offline: boolean) => {
      let n = 0;
      while (s.swarms[0].closed < 9 && s.t < 6 * 3600) {
        tick(s, dt, { offline, automation: !offline || n % 10 === 0 });
        n++;
        s.events.length = 0;
      }
      return s.swarms[0].ringTimes[8];
    };
    const on = ring9(mk(), 0.1, false);
    const off = ring9(mk(), 1, true);
    expect(on).toBeGreaterThan(0);
    expect(Math.abs(off / on - 1)).toBeLessThan(0.01);
  });
  it("summary from state differences, not from the (bounded) event queue", () => {
    const s = phase5();
    s.auto = 4;
    s.dial = 0.65;
    const owned0 = s.owned.length;
    const job = startOffline(s, 8 * 3600);
    job.runAll();
    const sm = job.summary();
    expect(sm.upgrades.length).toBe(s.owned.length - owned0);
    expect(sm.upgrades.length).toBeGreaterThan(2);
    expect(s.events.length).toBeLessThan(200); // compacted, not buffered
    expect(sm.heldAt11).toBe(true);
    expect(sm.capped).toBe(false);
    expect(startOffline(fresh(), 9 * 3600).summary().capped).toBe(true);
  });
  it("fractions of a second are not lost", () => {
    const a = fresh();
    a.E = 100;
    startOffline(a, 10.5).runAll();
    expect(a.t).toBeCloseTo(10.5, 6);
  });
  it("queued Mercury project buys Thin Film first, also offline without automation", () => {
    const s = fresh();
    s.owned.push("station", "moon", "belt");
    s.phase = 4;
    s.queued = "mercury";
    s.E = 1e11;
    s.M = 1e6;
    startOffline(s, 5).runAll();
    expect(s.owned.includes("thinFilm")).toBe(true);
    expect(s.phase).toBe(5);
  });
  it("automation with a queued project buys nothing else (reference logic)", () => {
    const s = fresh();
    s.auto = 2;
    s.owned.push("drone", "stationControl");
    s.E = 1e5;
    const gen0 = JSON.stringify(s.gen);
    tick(s, 1, { offline: true, automation: true });
    expect(JSON.stringify(s.gen)).toBe(gen0);
    s.queued = null;
    tick(s, 1, { offline: true, automation: true });
    expect(JSON.stringify(s.gen)).not.toBe(gen0);
  });
  it("flare catcher: by hand ×7 online, automatic ×4 after 12 s or offline", () => {
    const s = fresh({ meta: { ...emptyMeta(), cards: ["flareCatcher"] } });
    while (s.t < 121) tick(s, 0.1);
    expect(catchFlare(s)).toBe(true);
    expect(s.flare.mult).toBe(7);
    const u = fresh({ meta: { ...emptyMeta(), cards: ["flareCatcher"] } });
    while (u.t < 133) tick(u, 0.1);
    expect(u.flare.mult).toBe(4);
    expect(u.flare.boostUntil).toBeGreaterThan(u.t);
  });
  it("8 h offline in phase 5 under 1 s (benchmark)", () => {
    const s = phase5();
    s.auto = 4;
    s.dial = 0.65;
    const t0 = performance.now();
    startOffline(s, 8 * 3600).runAll();
    const ms = performance.now() - t0;
    console.log(`8 h offline: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});

describe("prestige", () => {
  it("speed bonus +1 per 10 % under reference, max 5", () => {
    expect(speedBonus(190, 190 * 60)).toBe(0);
    expect(speedBonus(190, 171 * 60)).toBe(1);
    expect(speedBonus(190, 150 * 60)).toBe(2);
    expect(speedBonus(100, 10 * 60)).toBe(5);
  });
  it("seeds frozen at 100 %, automation 1 and 2 kept, star chart point", () => {
    const r = play({ star: 1, dial: 0.65 });
    const s = r.state;
    expect(s.done).toBe(true);
    const seeds = s.wrap!.seeds;
    expect(seeds).toBeGreaterThanOrEqual(10);
    for (let i = 0; i < 600; i++) tick(s, 1);
    expect(s.wrap!.seeds).toBe(seeds);
    const n = prestige(s, "quickStart")!;
    expect(n.starN).toBe(2);
    expect(n.meta.seeds).toBe(seeds);
    expect(n.auto).toBe(2);
    expect(n.meta.cards).toEqual(["quickStart"]);
    expect(n.phase).toBe(2); // quick start: station finished
    expect(prestige(fresh())).toBeNull();
  });
  it("after star 7 comes endless mode without seeds", () => {
    const s = fresh({ star: 7 });
    s.done = true;
    s.wrap = { seeds: 10, speedBonus: 0, time: 1 };
    const n = prestige(s)!;
    expect(n.starN).toBe(0);
    expect(n.star.rules.length).toBe(2);
  });
  it("endless: never belt + white, source ≥ 1.5× graphene need", () => {
    for (let i = 0; i < 300; i++) {
      const st = endlessStar({ s: i * 7919 });
      expect(st.rules.includes("belt") && st.rules.includes("white")).toBe(false);
      const target = starTarget(st.L, st.flux);
      expect(st.src).toBeGreaterThanOrEqual(1.5 * target * 0.0015 * 0.999);
    }
  });
});

describe("save", () => {
  it("round trip identical", () => {
    const r = play({ star: 1, dial: 0.65, tmax: 90 * 60 });
    const txt = serialize(r.state, 123);
    const back = deserialize(txt).state;
    expect(serialize(back, 123)).toBe(txt);
  });
  it("broken checksum throws", () => {
    const s = fresh();
    const txt = serialize(s).replace('"E":0', '"E":5');
    expect(() => deserialize(txt)).toThrow();
    expect(checksum("abc")).toBe(checksum("abc"));
  });
  it("structure check: NaN, negative or missing fields throw SaveError", () => {
    const s = fresh();
    s.E = NaN;
    expect(() => deserialize(serialize(s))).toThrow(SaveError);
    const t = fresh();
    t.M = -5;
    expect(() => deserialize(serialize(t))).toThrow(SaveError);
    const u = fresh() as unknown as Record<string, unknown>;
    delete u.swarms;
    expect(() => deserialize(serialize(u as unknown as GameState))).toThrow(SaveError);
    const v = fresh();
    v.E = -1e-9; // rounding residue is clamped
    expect(deserialize(serialize(v)).state.E).toBe(0);
  });
  it("probe migration v1 -> v2 runs, a missing one throws SaveError", () => {
    const st = { a: 1 } as Record<string, unknown>;
    const out = migrate({ version: 1, state: st }, 2, { 1: (x) => ({ ...x, b: 2 }) });
    expect(out).toEqual({ a: 1, b: 2 });
    expect(() => migrate({ version: 1, state: st }, 2, {})).toThrow(SaveError);
  });
  it("broken import text throws SaveError", async () => {
    await expect(importText("SS1:AAAA")).rejects.toThrow(SaveError);
    await expect(importText("SS0:%%%")).rejects.toThrow(SaveError);
    await expect(importText("XX9:abc")).rejects.toThrow(SaveError);
  });
  it("export and import as text", async () => {
    const s = fresh();
    s.E = 12345;
    const txt = await exportText(s);
    expect(txt.startsWith("SS1:")).toBe(true);
    const back = await importText(txt);
    expect(back.state.E).toBe(12345);
  });
});

describe("ui helpers", () => {
  it("time to afford uses net inflow, longer of two costs", () => {
    const s = fresh();
    s.m.flowE = 10;
    s.m.flowM = 1;
    s.E = 0;
    s.M = 0;
    expect(timeToAfford(s, 100, 50)).toBe(50);
    s.m.flowE = 0;
    expect(timeToAfford(s, 100)).toBe(Infinity);
  });
  it("ring forecast settles 5 min after a dial change, log formula", () => {
    const s = phase5();
    setDial(s, 0.6);
    expect(ringForecast(s).settling).toBe(true);
    s.t += 400;
    s.m.growth = 0.01;
    const w = s.swarms[0];
    const f = ringForecast(s);
    expect(f.seconds).toBeCloseTo(Math.log(w.rings[0] / w.A) / 0.01, 6);
  });
  it("scene view fills the contract", () => {
    const s = phase5({ star: 4 });
    const v = sceneView(s);
    expect(v.companion).not.toBeNull();
    expect(v.swarm.tilts.length).toBe(12);
    arrangeRing(s, 3, 0.4);
    expect(s.swarms[0].tilts[3]).toBe(0.4);
  });
  it("about 40 achievements", () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(38);
  });
  it("building cost helper", () => {
    const s = fresh();
    expect(buildingCost(s, "cell").E).toBeCloseTo(11.5);
  });
});

describe("architecture", () => {
  it("core imports nothing from render, ui, audio, platform (only types from render)", () => {
    const files = import.meta.glob("../../src/core/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(10);
    for (const [f, src] of Object.entries(files)) {
      for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/gms)) {
        const isType = !!m[1];
        const path = m[2];
        if (/\.\.\/(ui|audio|platform)\//.test(path)) throw new Error(`${f} imports ${path}`);
        if (/\.\.\/render\//.test(path) && !isType) throw new Error(`${f} imports ${path} (only types allowed)`);
      }
      expect(src).not.toMatch(/\bdocument\.|\bwindow\.|localStorage/);
    }
  });
});
