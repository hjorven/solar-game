// GameState: one plain, JSON-serialisable object. Everything the game knows lives here.
import { DIAL2_START, DIAL_START, ETA_START, RHO_START, type GenId, type MassId, type ProjectId } from "./balance.ts";
import type { GameEvent } from "./events.ts";
import type { Rng } from "./rng.ts";
import { endlessStar, starDef, starTarget, type StarDef } from "./stars.ts";

export type CardId =
  | "quickStart"
  | "permSwarmControl"
  | "flareCatcher"
  | "longAbsence"
  | "heirloom"
  | "lightFoil"
  | "ringMaster"
  | "stardust";

export const CARDS: CardId[] = [
  "quickStart",
  "permSwarmControl",
  "flareCatcher",
  "longAbsence",
  "heirloom",
  "lightFoil",
  "ringMaster",
  "stardust",
];

export interface SwarmState {
  /** sail area m² */
  A: number;
  /** area for 100 % */
  target: number;
  /** ring thresholds (12), empty before phase 5 */
  rings: number[];
  closed: number;
  /** run time (s) when each ring closed */
  ringTimes: number[];
  /** lower bound for the fill of ring 1 */
  ringBase: number;
  /** tilt per ring (radians) */
  tilts: number[];
  /** rest at the start of the final act (0 = act not started) */
  actRest: number;
  done: boolean;
}

export interface FlareState {
  /** run time of the next spawn */
  next: number;
  /** catchable until (run time), 0 = none */
  visibleUntil: number;
  /** boost active until (run time) */
  boostUntil: number;
  mult: number;
  /** "fixed": first at 120 s, then every 300 s (tests). "random": 4-6 min */
  mode: "random" | "fixed";
}

export interface WrapInfo {
  seeds: number;
  speedBonus: number;
  time: number;
}

/** Persistent across runs (prestige) */
export interface MetaState {
  seeds: number;
  /** stars wrapped so far (campaign), 0..7 */
  starsDone: number;
  /** endless stars wrapped */
  endlessDone: number;
  cards: CardId[];
  achievements: string[];
  /** best time per star number (s), key "1".."7", "endless" */
  best: Record<string, number>;
  totals: { taps: number; flares: number; purchases: number; playTime: number; ringsClosed: number };
  /** seeds earned per star (for the star map) */
  seedsByStar: number[];
  /** story layer state (src/story, StoryState). Opaque for the core: copied on prestige, saved and loaded as is */
  story?: unknown;
}

export interface GameState {
  version: number;
  seed: number;
  rng: Rng;
  /** run time incl. absence (s) */
  t: number;
  /** current star: 1..7, 0 = endless */
  starN: number;
  star: StarDef;
  phase: number;
  E: number;
  M: number;
  gen: Record<GenId, number>;
  mass: Record<MassId, number>;
  /** all factories (bought + replicated) */
  F: number;
  /** bought factories */
  nF: number;
  kal: number;
  owned: string[];
  emul: number;
  mmul: number;
  fmul: number;
  rho: number;
  eta: number;
  rk: number;
  /** highest automation level owned 0..4 */
  auto: number;
  /** automation switches per level 1..4 (index 0..3) */
  autoOn: boolean[];
  rep: boolean;
  dial: number;
  /** binary: share of factories at the companion 0..1 */
  dial2: number;
  dialChangedAt: number;
  /** queued project (bought automatically), null = none */
  queued: ProjectId | null;
  /** queue the next project automatically when a phase opens */
  autoQueue: boolean;
  mined: number;
  swarms: SwarmState[];
  finalAct: boolean;
  done: boolean;
  wrap: WrapInfo | null;
  lastInput: number;
  flare: FlareState;
  tapSecond: number;
  tapCount: number;
  phaseTimes: number[];
  marks: string[];
  factoryMs: number;
  hints: string[];
  /** run statistics */
  run: { taps: number; flares: number; purchases: number; maxPause: number; lastBuy: number; tapsP1: number };
  meta: MetaState;
  // measurements for the UI (updated each tick, not essential to save)
  m: {
    P: number;
    Pgen: number;
    Pswarm: number;
    mult: number;
    massRate: number;
    sailRate: number;
    newFRate: number;
    repE: number;
    throttled: boolean;
    liftE: number;
    flowE: number;
    flowM: number;
    growth: number;
    lastA: number;
  };
  /** transient, not saved */
  events: GameEvent[];
}

export function emptyMeta(): MetaState {
  return {
    seeds: 0,
    starsDone: 0,
    endlessDone: 0,
    cards: [],
    achievements: [],
    best: {},
    totals: { taps: 0, flares: 0, purchases: 0, playTime: 0, ringsClosed: 0 },
    seedsByStar: [],
  };
}

export function makeSwarm(target: number): SwarmState {
  return { A: 0, target, rings: [], closed: 0, ringTimes: [], ringBase: 0, tilts: [], actRest: 0, done: false };
}

export interface NewGameOptions {
  seed?: number;
  /** 1..7 campaign star, 0 endless */
  star?: number;
  meta?: MetaState;
  flareMode?: "random" | "fixed";
}

export function newGame(opt: NewGameOptions = {}): GameState {
  const seed = opt.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = { s: seed };
  const meta = opt.meta ?? emptyMeta();
  const starN = opt.star ?? 1;
  const star = starN === 0 ? endlessStar(rng) : starDef(starN);
  const swarms = star.parts
    ? star.parts.map((L) => makeSwarm(starTarget(L, star.flux)))
    : [makeSwarm(starTarget(star.L, star.flux))];
  const s: GameState = {
    version: 1,
    seed,
    rng,
    t: 0,
    starN,
    star,
    phase: 1,
    E: 0,
    M: 0,
    gen: { cell: 1, wing: 0, smallsat: 0, module: 0, mirror: 0, plant: 0 },
    mass: { rover: 0, driver: 0, tug: 0, miner: 0 },
    F: 0,
    nF: 0,
    kal: 0,
    owned: [],
    emul: 1,
    mmul: 1,
    fmul: 1,
    rho: RHO_START,
    eta: ETA_START,
    rk: 0,
    auto: 0,
    autoOn: [true, true, true, true],
    rep: false,
    dial: DIAL_START,
    dial2: DIAL2_START,
    dialChangedAt: -1e9,
    queued: "station",
    autoQueue: true,
    mined: 0,
    swarms,
    finalAct: false,
    done: false,
    wrap: null,
    lastInput: 0,
    flare: { next: 120, visibleUntil: 0, boostUntil: 0, mult: 1, mode: opt.flareMode ?? "random" },
    tapSecond: -1,
    tapCount: 0,
    phaseTimes: [0],
    marks: [],
    factoryMs: 0,
    hints: [],
    run: { taps: 0, flares: 0, purchases: 0, maxPause: 0, lastBuy: 0, tapsP1: 0 },
    meta,
    m: { P: 0, Pgen: 0, Pswarm: 0, mult: 1, massRate: 0, sailRate: 0, newFRate: 0, repE: 0, throttled: false, liftE: 0, flowE: 0, flowM: 0, growth: 0, lastA: 0 },
    events: [],
  };
  // Automation 1 and 2 stay from star 2 on (01 §8.5)
  if (meta.starsDone + meta.endlessDone > 0) {
    s.auto = 2;
    s.owned.push("drone", "stationControl");
  }
  if (meta.cards.includes("lightFoil")) s.rho = 0.004;
  if (meta.cards.includes("quickStart")) {
    // run starts with the station finished (phase 2, 10 of each phase-1 building)
    s.phase = 2;
    s.phaseTimes = [0, 0];
    s.gen = { cell: 10, wing: 10, smallsat: 10, module: 0, mirror: 0, plant: 0 };
    s.owned.push("station");
    s.queued = "moon";
  }
  return s;
}

/** Total prestige bonus factor */
export function bonusOf(s: GameState): number {
  return 1 + 0.1 * s.meta.seeds;
}

export function has(s: GameState, id: string): boolean {
  return s.owned.includes(id);
}
